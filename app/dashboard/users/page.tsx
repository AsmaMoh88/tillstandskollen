import Link from 'next/link'
import { redirect } from 'next/navigation'
import { auth } from '../../../auth'
import { supabaseAdmin } from '../../../lib/supabase/server'
import { resolveTenant } from '../../../lib/utils/tenant'
import { UsersTable, type UserSummary } from './users-table'

interface PageProps {
  searchParams: Promise<{ tenant?: string }>
}

function maxLevel(levels: string[]): 'owner' | 'write' | 'read' {
  if (levels.includes('owner')) return 'owner'
  if (levels.includes('write')) return 'write'
  return 'read'
}

export default async function UsersPage({ searchParams }: PageProps) {
  const session = await auth()
  if (!session?.user) redirect('/')

  const params = await searchParams
  const tenant = await resolveTenant(params.tenant)
  if (!tenant) redirect('/?error=access_denied')

  const isMaqAdmin = session.role === 'maq_admin'
  const tenantParam = isMaqAdmin ? `?tenant=${tenant.id}` : ''

  const [permsResult, sitesResult, flagsResult] = await Promise.all([
    supabaseAdmin
      .from('permissions')
      .select('principal_email, principal_display_name, permission_level, site_id, is_inherited')
      .eq('tenant_id', tenant.id)
      .eq('principal_type', 'user')
      .not('principal_email', 'is', null),
    supabaseAdmin
      .from('sp_sites')
      .select('id, display_name, web_url')
      .eq('tenant_id', tenant.id),
    supabaseAdmin
      .from('flags')
      .select('principal_email')
      .eq('tenant_id', tenant.id)
      .eq('status', 'open')
      .not('principal_email', 'is', null),
  ])

  // Build site lookup
  const siteMap = new Map<string, { name: string; url: string }>()
  for (const s of sitesResult.data ?? []) {
    siteMap.set(s.id, { name: s.display_name ?? s.id, url: s.web_url ?? '' })
  }

  // Count flags per user email
  const flagsByEmail = new Map<string, number>()
  for (const f of flagsResult.data ?? []) {
    const email = (f.principal_email as string).toLowerCase()
    flagsByEmail.set(email, (flagsByEmail.get(email) ?? 0) + 1)
  }

  // Aggregate permissions by user email
  const userMap = new Map<
    string,
    {
      email: string
      displayName: string
      siteIds: Set<string>
      levels: string[]
      permissions: Array<{ siteId: string; level: string; isInherited: boolean }>
    }
  >()

  for (const perm of permsResult.data ?? []) {
    const email = (perm.principal_email as string).toLowerCase()
    if (!userMap.has(email)) {
      userMap.set(email, {
        email,
        displayName: (perm.principal_display_name as string) ?? '',
        siteIds: new Set(),
        levels: [],
        permissions: [],
      })
    }
    const entry = userMap.get(email)!
    entry.siteIds.add(perm.site_id as string)
    entry.levels.push(perm.permission_level as string)
    entry.permissions.push({
      siteId: perm.site_id as string,
      level: perm.permission_level as string,
      isInherited: (perm.is_inherited as boolean) ?? false,
    })
  }

  const users: UserSummary[] = Array.from(userMap.values())
    .map((u) => ({
      email: u.email,
      displayName: u.displayName || u.email,
      siteCount: u.siteIds.size,
      maxLevel: maxLevel(u.levels),
      flagCount: flagsByEmail.get(u.email) ?? 0,
      details: u.permissions.map((p) => ({
        siteName: siteMap.get(p.siteId)?.name ?? p.siteId,
        siteUrl: siteMap.get(p.siteId)?.url ?? '',
        level: p.level,
        isInherited: p.isInherited,
      })),
    }))
    .sort((a, b) => b.flagCount - a.flagCount || b.siteCount - a.siteCount)

  // Summary stats
  const ownerCount = users.filter((u) => u.maxLevel === 'owner').length
  const flaggedCount = users.filter((u) => u.flagCount > 0).length

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Link href={`/dashboard${tenantParam}`} className="text-sm text-gray-400 hover:text-gray-600">
              Översikt
            </Link>
            <span className="text-gray-300">/</span>
            <h1 className="text-xl font-semibold text-gray-900">Användare</h1>
          </div>
          <p className="text-sm text-gray-400 mt-0.5">{tenant.display_name ?? tenant.tenant_id}</p>
        </div>
      </div>

      {/* Quick stats */}
      <div className="grid grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Totalt</p>
          <p className="text-2xl font-bold text-gray-900">{users.length}</p>
          <p className="text-xs text-gray-400 mt-0.5">unika användare</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Ägare</p>
          <p className={`text-2xl font-bold ${ownerCount > 0 ? 'text-orange-600' : 'text-gray-900'}`}>{ownerCount}</p>
          <p className="text-xs text-gray-400 mt-0.5">har ägaråtkomst</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Flaggade</p>
          <p className={`text-2xl font-bold ${flaggedCount > 0 ? 'text-red-600' : 'text-gray-900'}`}>{flaggedCount}</p>
          <p className="text-xs text-gray-400 mt-0.5">med öppna flaggor</p>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
        <UsersTable users={users} />
      </div>
    </div>
  )
}
