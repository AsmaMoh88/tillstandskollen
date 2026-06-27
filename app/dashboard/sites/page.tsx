import Link from 'next/link'
import { redirect } from 'next/navigation'
import { auth } from '../../../auth'
import { supabaseAdmin } from '../../../lib/supabase/server'
import { resolveTenant } from '../../../lib/utils/tenant'
import { SiteList, type SiteSummary } from './site-list'

interface PageProps {
  searchParams: Promise<{ tenant?: string }>
}

export default async function SitesPage({ searchParams }: PageProps) {
  const session = await auth()
  if (!session?.user) redirect('/')

  const params = await searchParams
  const tenant = await resolveTenant(params.tenant)
  if (!tenant) redirect('/?error=access_denied')

  const isMaqAdmin = session.role === 'maq_admin'
  const tenantParam = isMaqAdmin ? `?tenant=${tenant.id}` : ''

  const [sitesResult, permsResult, flagsResult] = await Promise.all([
    supabaseAdmin
      .from('sp_sites')
      .select('id, display_name, web_url, synced_at')
      .eq('tenant_id', tenant.id)
      .order('display_name'),
    supabaseAdmin
      .from('permissions')
      .select('site_id, principal_type, principal_email, principal_display_name, permission_level, is_inherited')
      .eq('tenant_id', tenant.id),
    supabaseAdmin
      .from('flags')
      .select('site_id')
      .eq('tenant_id', tenant.id)
      .eq('status', 'open'),
  ])

  // Count open flags per site
  const flagsBySite = new Map<string, number>()
  for (const f of flagsResult.data ?? []) {
    const sid = f.site_id as string
    flagsBySite.set(sid, (flagsBySite.get(sid) ?? 0) + 1)
  }

  // Group permissions by site
  type RawPerm = {
    site_id: string
    principal_type: string
    principal_email: string | null
    principal_display_name: string | null
    permission_level: string
    is_inherited: boolean | null
  }

  const permsBySite = new Map<string, RawPerm[]>()
  for (const p of (permsResult.data ?? []) as RawPerm[]) {
    if (!permsBySite.has(p.site_id)) permsBySite.set(p.site_id, [])
    permsBySite.get(p.site_id)!.push(p)
  }

  const sites: SiteSummary[] = (sitesResult.data ?? []).map((s) => {
    const perms = permsBySite.get(s.id) ?? []
    return {
      id: s.id,
      siteName: s.display_name ?? s.id,
      webUrl: s.web_url ?? '',
      syncedAt: s.synced_at ?? null,
      ownerCount: perms.filter((p) => p.permission_level === 'owner').length,
      writeCount: perms.filter((p) => p.permission_level === 'write').length,
      readCount: perms.filter((p) => p.permission_level === 'read').length,
      anyoneCount: perms.filter((p) => p.principal_type === 'anyone').length,
      flagCount: flagsBySite.get(s.id) ?? 0,
      permissions: perms.map((p) => ({
        principalType: p.principal_type,
        email: p.principal_email ?? '',
        name: p.principal_display_name ?? '',
        level: p.permission_level,
        isInherited: p.is_inherited ?? false,
      })),
    }
  })

  const totalPerms = sites.reduce((acc, s) => acc + s.permissions.length, 0)
  const flaggedSites = sites.filter((s) => s.flagCount > 0).length
  const externalCount = sites.reduce((acc, s) => acc + s.anyoneCount, 0)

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
            <h1 className="text-xl font-semibold text-gray-900">Webbplatser</h1>
          </div>
          <p className="text-sm text-gray-400 mt-0.5">{tenant.display_name ?? tenant.tenant_id}</p>
        </div>
      </div>

      {/* Quick stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Webbplatser</p>
          <p className="text-2xl font-bold text-gray-900">{sites.length}</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Behörigheter</p>
          <p className="text-2xl font-bold text-gray-900">{totalPerms.toLocaleString('sv-SE')}</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Flaggade</p>
          <p className={`text-2xl font-bold ${flaggedSites > 0 ? 'text-red-600' : 'text-gray-900'}`}>{flaggedSites}</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Extern åtkomst</p>
          <p className={`text-2xl font-bold ${externalCount > 0 ? 'text-amber-600' : 'text-gray-900'}`}>{externalCount}</p>
        </div>
      </div>

      {/* Site list */}
      <SiteList sites={sites} />
    </div>
  )
}
