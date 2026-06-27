import { auth } from '../../../auth'
import { supabaseAdmin } from '../../../lib/supabase/server'
import { getGraphClient } from '../../../lib/graph/client'
import {
  getSites,
  getSitePermissions,
  getUsers,
  type SitePermission,
  type GraphUser,
} from '../../../lib/graph/sharepoint'

export async function POST(request: Request) {
  const session = await auth()
  if (!session?.user) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // Parse optional body (MAQ admin may specify a target tenant)
  let targetTenantId: string | undefined
  try {
    const body = await request.json()
    targetTenantId = body?.targetTenantId as string | undefined
  } catch {
    // No body or invalid JSON — fall through to session-based lookup
  }

  const isMaqAdmin = session.role === 'maq_admin'
  console.log('[sync] email:', session.user?.email, 'isMaqAdmin:', isMaqAdmin, 'targetTenantId:', targetTenantId)

  let tenant: Record<string, unknown> | null = null

  if (targetTenantId && isMaqAdmin) {
    const { data, error } = await supabaseAdmin
      .from('tenants')
      .select('*')
      .eq('id', targetTenantId)
      .single()
    console.log('[sync] admin target tenant lookup:', data, error)
    tenant = data
  } else {
    const msTenantId = session.tenantId
    if (!msTenantId) {
      return Response.json({ error: 'No tenant in session' }, { status: 400 })
    }
    const { data, error } = await supabaseAdmin
      .from('tenants')
      .select('*')
      .eq('tenant_id', msTenantId)
      .single()
    console.log('[sync] tenant lookup:', data, error)
    tenant = data
  }

  if (!tenant) {
    return Response.json({ error: 'Tenant not found' }, { status: 404 })
  }

  const tenantId = tenant.id as string
  const graphClient = getGraphClient(tenant.tenant_id as string)

  const { data: syncJob } = await supabaseAdmin
    .from('sync_jobs')
    .insert({
      tenant_id: tenantId,
      status: 'running',
      started_at: new Date().toISOString(),
    })
    .select('id')
    .single()

  const jobId = syncJob?.id

  try {
    // 1. Fetch and upsert sites
    const sites = await getSites(graphClient)
    console.log(`[sync] getSites returned ${sites.length} sites`)

    const siteIdMap: Record<string, string> = {}

    for (const site of sites) {
      const { data: row, error: siteUpsertError } = await supabaseAdmin
        .from('sp_sites')
        .upsert(
          {
            tenant_id: tenantId,
            site_id: site.id,
            display_name: site.displayName,
            web_url: site.webUrl,
            synced_at: new Date().toISOString(),
          },
          { onConflict: 'tenant_id,site_id' }
        )
        .select('id')
        .single()

      if (siteUpsertError) {
        console.error(`[sync] sp_sites upsert ERROR for "${site.displayName}":`, siteUpsertError)
      }
      if (row) {
        siteIdMap[site.id] = row.id
      } else {
        console.warn(`[sync] sp_sites upsert returned no row for "${site.displayName}" — skipping permissions`)
      }
    }

    console.log(`[sync] siteIdMap has ${Object.keys(siteIdMap).length} entries out of ${sites.length} sites`)

    // 2. Fetch permissions for each site and upsert
    // Deduplication key: (site_id, ms_permission_id) — requires unique constraint in Supabase
    const allPermissions: (SitePermission & { supabaseSiteId: string })[] = []

    for (const site of sites) {
      const supabaseSiteId = siteIdMap[site.id]
      if (!supabaseSiteId) continue

      const perms = await getSitePermissions(graphClient, site.id)
      console.log(`[sync] site "${site.displayName}": ${perms.length} permissions extracted`)

      for (const perm of perms) {
        allPermissions.push({ ...perm, supabaseSiteId })
      }

      if (perms.length > 0) {
        const rows = perms.map((p) => ({
          tenant_id: tenantId,
          site_id: supabaseSiteId,
          ms_permission_id: p.msPermissionId,
          principal_type: p.principalType,
          principal_email: p.email,
          principal_display_name: p.displayName,
          permission_level: p.permissionLevel,
          is_inherited: p.isInherited,
        }))
        console.log(`[sync]   upserting ${rows.length} rows for "${site.displayName}"`)
        const { error: upsertError } = await supabaseAdmin
          .from('permissions')
          .upsert(rows, { onConflict: 'site_id,ms_permission_id' })
        if (upsertError) {
          console.error(`[sync]   permissions upsert ERROR for "${site.displayName}":`, upsertError)
        }
      }
    }

    // 3. Fetch tenant directory users — keyed by lowercase email
    const users = await getUsers(graphClient)
    const userByEmail: Record<string, GraphUser> = {}
    for (const u of users) {
      if (u.mail) userByEmail[u.mail.toLowerCase()] = u
    }

    // 4. Clear previous open flags and re-evaluate from fresh data
    await supabaseAdmin
      .from('flags')
      .delete()
      .eq('tenant_id', tenantId)
      .eq('status', 'open')

    const flagsToInsert: Record<string, unknown>[] = []

    // Only user-type permissions can be cross-referenced against the directory
    const userPerms = allPermissions.filter(
      (p) => p.principalType === 'user' && p.email
    )

    for (const perm of userPerms) {
      const user = userByEmail[perm.email]

      if (!user) {
        // Permission for someone not found in the tenant directory
        flagsToInsert.push({
          tenant_id: tenantId,
          site_id: perm.supabaseSiteId,
          flag_type: 'orphaned_permission',
          severity: 'critical',
          principal_display_name: perm.displayName,
          principal_email: perm.email,
          status: 'open',
        })
      } else if (!user.accountEnabled) {
        // Disabled account still has access
        flagsToInsert.push({
          tenant_id: tenantId,
          site_id: perm.supabaseSiteId,
          flag_type: 'disabled_user_access',
          severity: 'critical',
          principal_display_name: perm.displayName,
          principal_email: perm.email,
          status: 'open',
        })
      } else if (user.userType === 'Guest') {
        // External guest with access
        flagsToInsert.push({
          tenant_id: tenantId,
          site_id: perm.supabaseSiteId,
          flag_type: 'guest_access',
          severity: 'high',
          principal_display_name: perm.displayName,
          principal_email: perm.email,
          status: 'open',
        })
      }
    }

    if (flagsToInsert.length > 0) {
      await supabaseAdmin.from('flags').insert(flagsToInsert)
    }

    if (jobId) {
      await supabaseAdmin
        .from('sync_jobs')
        .update({
          status: 'completed',
          completed_at: new Date().toISOString(),
          sites_count: sites.length,
          permissions_count: allPermissions.length,
          flags_count: flagsToInsert.length,
        })
        .eq('id', jobId)
    }

    return Response.json({
      success: true,
      sitesCount: sites.length,
      permissionsCount: allPermissions.length,
      flagsCount: flagsToInsert.length,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Okänt fel'

    if (jobId) {
      await supabaseAdmin
        .from('sync_jobs')
        .update({
          status: 'failed',
          completed_at: new Date().toISOString(),
          error_message: message,
        })
        .eq('id', jobId)
    }

    return Response.json({ error: message }, { status: 500 })
  }
}
