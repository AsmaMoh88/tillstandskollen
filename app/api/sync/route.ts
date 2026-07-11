import { auth } from '../../../auth'
import { supabaseAdmin } from '../../../lib/supabase/server'
import { getGraphClient, getSharePointToken } from '../../../lib/graph/client'
import {
  getSites,
  getSitePermissions,
  getUsers,
  type SitePermission,
  type GraphUser,
  type Site,
} from '../../../lib/graph/sharepoint'

const LEVEL_RANK: Record<string, number> = { owner: 3, write: 2, read: 1 }

function levelRank(level: string): number {
  return LEVEL_RANK[level] ?? 0
}

export async function POST(request: Request) {
  const session = await auth()
  if (!session?.user) return Response.json({ error: 'Unauthorized' }, { status: 401 })

  let targetTenantId: string | undefined
  try {
    const body = await request.json()
    targetTenantId = body?.targetTenantId as string | undefined
  } catch { /* no body */ }

  const isMaqAdmin = session.role === 'maq_admin'
  let tenant: Record<string, unknown> | null = null

  if (targetTenantId && isMaqAdmin) {
    const { data } = await supabaseAdmin.from('tenants').select('*').eq('id', targetTenantId).single()
    tenant = data
  } else {
    const msTenantId = session.tenantId
    if (!msTenantId) return Response.json({ error: 'No tenant in session' }, { status: 400 })
    const { data } = await supabaseAdmin.from('tenants').select('*').eq('tenant_id', msTenantId).single()
    tenant = data
  }

  if (!tenant) return Response.json({ error: 'Tenant not found' }, { status: 404 })

  const tenantId     = tenant.id as string
  const msTenantId   = tenant.tenant_id as string
  const graphClient  = getGraphClient(msTenantId)

  const { data: syncJob } = await supabaseAdmin
    .from('sync_jobs')
    .insert({ tenant_id: tenantId, status: 'running', started_at: new Date().toISOString() })
    .select('id')
    .single()
  const jobId = syncJob?.id

  try {
    // ── Phase 1: directory users (all pages) ────────────────────────────────────
    console.log('[sync] Fetching all AAD users…')
    const aadUsers = await getUsers(graphClient)
    const userByEmail: Record<string, GraphUser> = {}
    for (const u of aadUsers) {
      if (u.mail) userByEmail[u.mail] = u  // mail is already lowercase from getUsers
    }
    console.log(`[sync] ${aadUsers.length} AAD users loaded`)

    // ── Phase 2: sites ──────────────────────────────────────────────────────────
    const sites = await getSites(graphClient)
    console.log(`[sync] ${sites.length} sites found`)
    if (sites.length === 0) {
      await supabaseAdmin.from('sync_jobs').update({
        status: 'completed', completed_at: new Date().toISOString(),
        sites_count: 0, permissions_count: 0, flags_count: 0,
      }).eq('id', jobId)
      return Response.json({ success: true, sitesCount: 0, permissionsCount: 0, flagsCount: 0 })
    }

    // Upsert all sites and build site ID map
    const siteIdMap: Record<string, string> = {}  // Graph site ID → Supabase UUID
    for (const site of sites) {
      const { data: row, error } = await supabaseAdmin
        .from('sp_sites')
        .upsert(
          { tenant_id: tenantId, site_id: site.id, display_name: site.displayName, web_url: site.webUrl, synced_at: new Date().toISOString() },
          { onConflict: 'tenant_id,site_id' }
        )
        .select('id')
        .single()
      if (error) console.error(`[sync] sp_sites upsert error "${site.displayName}":`, error)
      if (row) siteIdMap[site.id] = row.id
    }

    // ── Phase 3: SharePoint token for site group expansion ──────────────────────
    const spHostUrl = new URL(sites[0].webUrl).origin  // e.g. https://contoso.sharepoint.com
    console.log(`[sync] Getting SharePoint token for ${spHostUrl}…`)
    const spToken = await getSharePointToken(msTenantId, spHostUrl)
    if (!spToken) console.warn('[sync] SharePoint token unavailable — site groups will not be expanded')

    // ── Phase 4: scan all sites in parallel ────────────────────────────────────
    console.log(`[sync] Scanning ${sites.length} sites in parallel…`)
    type SiteResult = { site: Site; supabaseSiteId: string; perms: SitePermission[] }

    const siteResults = await Promise.allSettled<SiteResult>(
      sites
        .filter((site) => siteIdMap[site.id])  // only sites that were upserted successfully
        .map(async (site, idx) => {
          const supabaseSiteId = siteIdMap[site.id]
          console.log(`[sync] Scanning site ${idx + 1}/${sites.length}: "${site.displayName}"`)
          const perms = await getSitePermissions(
            graphClient,
            site,
            spToken,
            (msg) => console.log(msg)
          )
          console.log(`[sync]   → ${perms.length} permissions (raw, before dedup)`)
          return { site, supabaseSiteId, perms }
        })
    )

    // Collect all permissions across all sites
    type ExpandedPerm = SitePermission & { supabaseSiteId: string }
    const allPerms: ExpandedPerm[] = []

    for (const result of siteResults) {
      if (result.status === 'rejected') {
        console.error('[sync] Site scan failed:', result.reason)
        continue
      }
      const { supabaseSiteId, perms } = result.value
      for (const p of perms) {
        allPerms.push({ ...p, supabaseSiteId })
      }
    }

    console.log(`[sync] Total raw permissions collected: ${allPerms.length}`)

    // ── Phase 5: deduplicate — per (supabaseSiteId, email) keep highest level ──
    // Anyone-type links are kept separately (by their original permId)
    const userDedup = new Map<string, ExpandedPerm>()
    const anyonePerms: ExpandedPerm[] = []

    for (const perm of allPerms) {
      if (perm.principalType === 'anyone') {
        anyonePerms.push(perm)
        continue
      }
      if (!perm.email) continue  // skip group stubs with no email

      const key = `${perm.supabaseSiteId}:${perm.email}`
      const existing = userDedup.get(key)
      if (!existing || levelRank(perm.permissionLevel) > levelRank(existing.permissionLevel)) {
        userDedup.set(key, perm)
      }
    }

    // Build deduplicated rows — give each user permission a stable synthetic ID
    const dedupedUserRows = Array.from(userDedup.values()).map((p) => ({
      tenant_id: tenantId,
      site_id: p.supabaseSiteId,
      ms_permission_id: `user:${p.email}`,   // stable across syncs
      principal_type: 'user',
      principal_email: p.email,
      principal_display_name: p.displayName,
      permission_level: p.permissionLevel,
      is_inherited: p.isInherited,
    }))

    const anyoneRows = anyonePerms.map((p) => ({
      tenant_id: tenantId,
      site_id: p.supabaseSiteId,
      ms_permission_id: p.msPermissionId,
      principal_type: 'anyone',
      principal_email: '',
      principal_display_name: p.displayName,
      permission_level: p.permissionLevel,
      is_inherited: p.isInherited,
    }))

    const allRows = [...dedupedUserRows, ...anyoneRows]
    console.log(
      `[sync] After dedup: ${dedupedUserRows.length} user permissions + ${anyoneRows.length} sharing links = ${allRows.length} total`
    )

    // ── Phase 6: replace permissions (delete old + insert new) ─────────────────
    await supabaseAdmin.from('permissions').delete().eq('tenant_id', tenantId)

    if (allRows.length > 0) {
      // Insert in batches of 500 to stay within Supabase limits
      for (let i = 0; i < allRows.length; i += 500) {
        const batch = allRows.slice(i, i + 500)
        const { error } = await supabaseAdmin.from('permissions').insert(batch)
        if (error) console.error(`[sync] permissions insert error (batch ${i}):`, error)
      }
    }

    // ── Phase 7: flag detection ─────────────────────────────────────────────────
    await supabaseAdmin.from('flags').delete().eq('tenant_id', tenantId).eq('status', 'open')
    const flagsToInsert: Record<string, unknown>[] = []

    // Use deduplicated user permissions for flag analysis
    const uniqueUserPerms = Array.from(userDedup.values())

    for (const perm of uniqueUserPerms) {
      const user = userByEmail[perm.email]
      if (!user) {
        // Not in AAD directory — orphaned permission
        flagsToInsert.push({
          tenant_id: tenantId, site_id: perm.supabaseSiteId,
          flag_type: 'orphaned_permission', severity: 'critical',
          principal_display_name: perm.displayName, principal_email: perm.email, status: 'open',
        })
      } else if (!user.accountEnabled) {
        // Disabled/former employee still has access
        flagsToInsert.push({
          tenant_id: tenantId, site_id: perm.supabaseSiteId,
          flag_type: 'former_employee', severity: 'critical',
          principal_display_name: perm.displayName || user.displayName, principal_email: perm.email, status: 'open',
        })
      } else if (user.userType === 'Guest') {
        // External guest
        flagsToInsert.push({
          tenant_id: tenantId, site_id: perm.supabaseSiteId,
          flag_type: 'guest_access', severity: 'high',
          principal_display_name: perm.displayName || user.displayName, principal_email: perm.email, status: 'open',
        })
      }
    }

    // External sharing links
    for (const perm of anyonePerms) {
      flagsToInsert.push({
        tenant_id: tenantId, site_id: perm.supabaseSiteId,
        flag_type: 'external_sharing', severity: 'medium',
        principal_display_name: perm.displayName, principal_email: '', status: 'open',
      })
    }

    // Over-privileged: owner access on 3+ sites
    const ownerSitesByEmail = new Map<string, Set<string>>()
    for (const perm of uniqueUserPerms) {
      if (perm.permissionLevel === 'owner' && perm.email) {
        if (!ownerSitesByEmail.has(perm.email)) ownerSitesByEmail.set(perm.email, new Set())
        ownerSitesByEmail.get(perm.email)!.add(perm.supabaseSiteId)
      }
    }
    for (const [email, siteIds] of ownerSitesByEmail) {
      if (siteIds.size >= 3) {
        const perm = uniqueUserPerms.find((p) => p.email === email)!
        const user = userByEmail[email]
        const [firstSiteId] = siteIds
        flagsToInsert.push({
          tenant_id: tenantId, site_id: firstSiteId,
          flag_type: 'over_privileged', severity: 'high',
          principal_display_name: user?.displayName ?? perm.displayName,
          principal_email: email, status: 'open',
        })
      }
    }

    if (flagsToInsert.length > 0) {
      await supabaseAdmin.from('flags').insert(flagsToInsert)
    }

    console.log(
      `[sync] Done — sites: ${sites.length}, users: ${aadUsers.length}, ` +
      `permissions: ${allRows.length}, flags: ${flagsToInsert.length}`
    )

    // ── Phase 8: update job + tenant ───────────────────────────────────────────
    if (jobId) {
      await supabaseAdmin.from('sync_jobs').update({
        status: 'completed', completed_at: new Date().toISOString(),
        sites_count: sites.length,
        permissions_count: allRows.length,
        flags_count: flagsToInsert.length,
      }).eq('id', jobId)
    }

    // Try to update tenants.last_sync_at (column may not exist — ignore error)
    await supabaseAdmin.from('tenants')
      .update({ last_sync_at: new Date().toISOString() })
      .eq('id', tenantId)

    return Response.json({
      success: true,
      sitesCount: sites.length,
      usersCount: aadUsers.length,
      permissionsCount: allRows.length,
      flagsCount: flagsToInsert.length,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Okänt fel'
    console.error('[sync] Fatal error:', error)
    if (jobId) {
      await supabaseAdmin.from('sync_jobs').update({
        status: 'failed', completed_at: new Date().toISOString(), error_message: message,
      }).eq('id', jobId)
    }
    return Response.json({ error: message }, { status: 500 })
  }
}
