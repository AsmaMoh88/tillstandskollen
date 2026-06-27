import Link from 'next/link'
import { redirect } from 'next/navigation'
import { auth } from '../../auth'
import { supabaseAdmin } from '../../lib/supabase/server'
import { FlagsTable, type Flag } from './components/flags-table'
import { SyncSection } from './components/sync-section'
import { TenantSelector } from './components/tenant-selector'
import { calculateHealthScore, healthColor } from '../../lib/utils/health'

interface PageProps {
  searchParams: Promise<{ tenant?: string }>
}

type TenantRow = { id: string; tenant_id: string; display_name: string | null }

function StatCard({
  label,
  value,
  valueClass,
  sub,
}: {
  label: string
  value: string | number
  valueClass?: string
  sub?: string
}) {
  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 sm:p-5">
      <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">{label}</p>
      <p className={`text-2xl sm:text-3xl font-bold tabular-nums ${valueClass ?? 'text-gray-900'}`}>
        {value}
      </p>
      {sub && <p className="text-xs text-gray-400 mt-1">{sub}</p>}
    </div>
  )
}

export default async function DashboardPage({ searchParams }: PageProps) {
  const [session, params] = await Promise.all([auth(), searchParams])
  if (!session?.user) redirect('/')

  const isMaqAdmin = session.role === 'maq_admin'

  let tenant: TenantRow | null = null
  let allTenants: TenantRow[] = []

  if (isMaqAdmin) {
    const { data } = await supabaseAdmin
      .from('tenants')
      .select('id, tenant_id, display_name')
      .eq('status', 'active')
      .order('display_name', { ascending: true })
    allTenants = (data ?? []) as TenantRow[]
    const selectedId = params.tenant
    tenant = selectedId
      ? (allTenants.find((t) => t.id === selectedId) ?? allTenants[0] ?? null)
      : (allTenants.find((t) => t.tenant_id === session.tenantId) ?? allTenants[0] ?? null)
  } else {
    const { data } = await supabaseAdmin
      .from('tenants')
      .select('id, tenant_id, display_name')
      .eq('tenant_id', session.tenantId)
      .single()
    tenant = data as TenantRow | null
  }

  const tenantId = tenant?.id

  // Open flags (for table + stats)
  const { data: rawFlags } = tenantId
    ? await supabaseAdmin
        .from('flags')
        .select('id, flag_type, severity, principal_display_name, principal_email, created_at, status, sp_sites(display_name)')
        .eq('tenant_id', tenantId)
        .eq('status', 'open')
        .order('severity', { ascending: true })
    : { data: [] }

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

  // Stats
  const { count: totalPermissions } = tenantId
    ? await supabaseAdmin.from('permissions').select('*', { count: 'exact', head: true }).eq('tenant_id', tenantId)
    : { count: 0 }

  const criticalCount   = flags.filter((f) => f.severity === 'critical').length
  const formerEmployees = flags.filter((f) => ['disabled_user_access', 'former_employee'].includes(f.flag_type)).length
  const externalGuests  = flags.filter((f) => ['guest_access', 'external_sharing'].includes(f.flag_type)).length
  const healthScore     = calculateHealthScore(flags)

  const { data: lastSyncJob } = tenantId
    ? await supabaseAdmin
        .from('sync_jobs')
        .select('completed_at')
        .eq('tenant_id', tenantId)
        .eq('status', 'completed')
        .order('completed_at', { ascending: false })
        .limit(1)
        .single()
    : { data: null }

  const previewFlags  = flags.slice(0, 10)
  const hasMoreFlags  = flags.length > 10
  const tenantParam   = tenant ? `?tenant=${tenant.id}` : ''

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Page header */}
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Översikt</h1>
          <p className="text-sm text-gray-400 mt-0.5">
            {tenant?.display_name ?? 'Din organisation'}
            {lastSyncJob?.completed_at && (
              <> · Senast skannad {new Date(lastSyncJob.completed_at).toLocaleDateString('sv-SE')}</>
            )}
          </p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          {isMaqAdmin && allTenants.length > 0 && (
            <TenantSelector
              tenants={allTenants.map((t) => ({ id: t.id, display_name: t.display_name ?? t.tenant_id }))}
              selectedId={tenant?.id ?? ''}
            />
          )}
        </div>
      </div>

      {/* 6 stat cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-4">
        <StatCard
          label="Behörigheter"
          value={(totalPermissions ?? 0).toLocaleString('sv-SE')}
          sub="skannade totalt"
        />
        <StatCard
          label="Öppna flaggor"
          value={flags.length}
          valueClass={flags.length > 0 ? 'text-red-600' : 'text-green-600'}
          sub={flags.length > 0 ? 'kräver åtgärd' : 'allt OK'}
        />
        <StatCard
          label="Kritiska flaggor"
          value={criticalCount}
          valueClass={criticalCount > 0 ? 'text-red-700' : 'text-gray-900'}
          sub="högsta prioritet"
        />
        <StatCard
          label="Tidigare anställda"
          value={formerEmployees}
          valueClass={formerEmployees > 0 ? 'text-orange-600' : 'text-gray-900'}
          sub="inaktiva konton"
        />
        <StatCard
          label="Externa gäster"
          value={externalGuests}
          valueClass={externalGuests > 0 ? 'text-amber-600' : 'text-gray-900'}
          sub="gäst- och extern åtkomst"
        />
        <StatCard
          label="Hälsopoäng"
          value={healthScore}
          valueClass={healthColor(healthScore)}
          sub="av 100"
        />
      </div>

      {/* Scan section */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-semibold text-gray-900">
            Skanning
            {isMaqAdmin && tenant && (
              <span className="ml-2 text-xs font-normal text-gray-400">
                — {tenant.display_name ?? tenant.tenant_id}
              </span>
            )}
          </h2>
        </div>
        <SyncSection
          lastSync={lastSyncJob?.completed_at ?? null}
          targetTenantId={isMaqAdmin && tenant ? tenant.id : undefined}
        />
      </div>

      {/* Recent flags */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-gray-900">Öppna flaggor</h2>
            {flags.length > 0 && (
              <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-red-100 text-red-700">
                {flags.length}
              </span>
            )}
          </div>
          {hasMoreFlags && (
            <Link
              href={`/dashboard/flags${tenantParam}`}
              className="text-sm text-[#1A3C8F] hover:underline font-medium"
            >
              Visa alla →
            </Link>
          )}
        </div>
        <div className="p-5">
          <FlagsTable flags={previewFlags} />
          {hasMoreFlags && (
            <div className="mt-4 pt-4 border-t border-gray-100 text-center">
              <Link
                href={`/dashboard/flags${tenantParam}`}
                className="text-sm text-[#1A3C8F] hover:underline"
              >
                Visa alla {flags.length} flaggor →
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
