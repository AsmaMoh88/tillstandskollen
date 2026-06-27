import Link from 'next/link'
import { redirect } from 'next/navigation'
import { auth } from '../../../auth'
import { supabaseAdmin } from '../../../lib/supabase/server'
import { FlagsTable, type Flag } from '../components/flags-table'
import { resolveTenant } from '../../../lib/utils/tenant'
import { FLAG_TYPE_LABEL, SEVERITY_LABEL } from '../../../lib/utils/tenant'

interface PageProps {
  searchParams: Promise<{
    tenant?: string
    severity?: string
    type?: string
    status?: string
  }>
}

export default async function FlagsPage({ searchParams }: PageProps) {
  const session = await auth()
  if (!session?.user) redirect('/')

  const params = await searchParams
  const tenant = await resolveTenant(params.tenant)
  if (!tenant) redirect('/?error=access_denied')

  const tenantId = tenant.id
  const isMaqAdmin = session.role === 'maq_admin'
  const tenantParam = isMaqAdmin ? `?tenant=${tenant.id}` : ''

  // Build query
  let query = supabaseAdmin
    .from('flags')
    .select('id, flag_type, severity, principal_display_name, principal_email, created_at, status, sp_sites(display_name)')
    .eq('tenant_id', tenantId)
    .order('severity', { ascending: true })
    .order('created_at', { ascending: false })

  const statusFilter = params.status === 'all' ? null : 'open'
  if (statusFilter) query = query.eq('status', statusFilter)
  if (params.severity) query = query.eq('severity', params.severity)
  if (params.type) query = query.eq('flag_type', params.type)

  const { data: rawFlags } = await query

  const flags: Flag[] = (rawFlags ?? []).map((f: Record<string, unknown>) => ({
    id: f.id as string,
    flag_type: f.flag_type as string,
    severity: f.severity as Flag['severity'],
    principal_display_name: f.principal_display_name as string | null,
    principal_email: f.principal_email as string | null,
    site_display_name: (f.sp_sites as { display_name?: string } | null)?.display_name ?? null,
    created_at: f.created_at as string,
    status: f.status as string,
  }))

  // Build filter hrefs (preserve tenant param)
  const base = `/dashboard/flags${tenantParam}`
  const baseWithQ = tenantParam ? base + '&' : base + '?'

  function withFilter(key: string, value: string) {
    const parts: string[] = []
    if (isMaqAdmin) parts.push(`tenant=${tenant!.id}`)
    if (key !== 'severity' && params.severity) parts.push(`severity=${params.severity}`)
    if (key !== 'type' && params.type) parts.push(`type=${params.type}`)
    if (key !== 'status' && params.status) parts.push(`status=${params.status}`)
    if (value) parts.push(`${key}=${value}`)
    return parts.length ? `/dashboard/flags?${parts.join('&')}` : '/dashboard/flags'
  }

  const severities = ['critical', 'high', 'medium', 'low'] as const
  const flagTypes = Object.keys(FLAG_TYPE_LABEL)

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
            <h1 className="text-xl font-semibold text-gray-900">Flaggor</h1>
          </div>
          <p className="text-sm text-gray-400 mt-0.5">{tenant.display_name ?? tenant.tenant_id}</p>
        </div>
        <span className="px-3 py-1 bg-gray-100 text-gray-600 rounded-full text-sm font-medium">
          {flags.length} resultat
        </span>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 space-y-3">
        {/* Status */}
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-semibold text-gray-400 uppercase tracking-wide w-16">Status</span>
          {[
            { label: 'Öppna', value: '' },
            { label: 'Alla', value: 'all' },
          ].map(({ label, value }) => {
            const active = (params.status ?? '') === value
            return (
              <Link
                key={label}
                href={withFilter('status', value)}
                className={`px-3 py-1 text-sm rounded-lg border transition-colors ${active ? 'bg-[#1A3C8F] text-white border-[#1A3C8F]' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}
              >
                {label}
              </Link>
            )
          })}
        </div>

        {/* Severity */}
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-semibold text-gray-400 uppercase tracking-wide w-16">Allvarlighet</span>
          <Link
            href={withFilter('severity', '')}
            className={`px-3 py-1 text-sm rounded-lg border transition-colors ${!params.severity ? 'bg-[#1A3C8F] text-white border-[#1A3C8F]' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}
          >
            Alla
          </Link>
          {severities.map((s) => (
            <Link
              key={s}
              href={withFilter('severity', s)}
              className={`px-3 py-1 text-sm rounded-lg border transition-colors ${params.severity === s ? 'bg-[#1A3C8F] text-white border-[#1A3C8F]' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}
            >
              {SEVERITY_LABEL[s]}
            </Link>
          ))}
        </div>

        {/* Type */}
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-semibold text-gray-400 uppercase tracking-wide w-16">Typ</span>
          <Link
            href={withFilter('type', '')}
            className={`px-3 py-1 text-sm rounded-lg border transition-colors ${!params.type ? 'bg-[#1A3C8F] text-white border-[#1A3C8F]' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}
          >
            Alla
          </Link>
          {flagTypes.map((t) => (
            <Link
              key={t}
              href={withFilter('type', t)}
              className={`px-3 py-1 text-sm rounded-lg border transition-colors ${params.type === t ? 'bg-[#1A3C8F] text-white border-[#1A3C8F]' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}
            >
              {FLAG_TYPE_LABEL[t]}
            </Link>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
        <FlagsTable flags={flags} />
      </div>
    </div>
  )
}
