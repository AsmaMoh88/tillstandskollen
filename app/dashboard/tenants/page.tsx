import Link from 'next/link'
import { redirect } from 'next/navigation'
import { auth } from '../../../auth'
import { supabaseAdmin } from '../../../lib/supabase/server'
import { calculateHealthScore, healthBadgeClass, healthColor } from '../../../lib/utils/health'

export default async function TenantsPage() {
  const session = await auth()
  if (!session?.user || session.role !== 'maq_admin') redirect('/dashboard')

  const { data: tenants } = await supabaseAdmin
    .from('tenants')
    .select('id, tenant_id, display_name, domain, status, created_at')
    .eq('status', 'active')
    .order('display_name', { ascending: true })

  const tenantStats = await Promise.all(
    (tenants ?? []).map(async (t) => {
      const [openFlagsResult, lastSyncResult] = await Promise.all([
        supabaseAdmin
          .from('flags')
          .select('severity')
          .eq('tenant_id', t.id)
          .eq('status', 'open'),
        supabaseAdmin
          .from('sync_jobs')
          .select('completed_at')
          .eq('tenant_id', t.id)
          .eq('status', 'completed')
          .order('completed_at', { ascending: false })
          .limit(1)
          .single(),
      ])

      const openFlags = openFlagsResult.data ?? []
      const healthScore = calculateHealthScore(openFlags)
      const criticalCount = openFlags.filter((f) => f.severity === 'critical').length

      return {
        ...t,
        openFlagCount: openFlags.length,
        criticalCount,
        healthScore,
        lastSync: lastSyncResult.data?.completed_at ?? null,
      }
    }),
  )

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-xl font-semibold text-gray-900">Klienter</h1>
        <p className="text-sm text-gray-400 mt-0.5">
          {tenantStats.length} aktiva klienter
        </p>
      </div>

      {/* Tenant grid */}
      {tenantStats.length === 0 ? (
        <div className="text-center py-16 text-gray-400">
          <p className="text-lg font-medium">Inga aktiva klienter</p>
          <p className="text-sm mt-1">Lägg till en klient i Supabase för att komma igång.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {tenantStats.map((t) => (
            <div
              key={t.id}
              className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 hover:shadow-md transition-shadow"
            >
              {/* Tenant name + domain */}
              <div className="flex items-start justify-between mb-4">
                <div className="min-w-0">
                  <p className="font-semibold text-gray-900 truncate">
                    {t.display_name ?? t.tenant_id}
                  </p>
                  {t.domain && (
                    <p className="text-xs text-gray-400 mt-0.5">{t.domain}</p>
                  )}
                </div>
                <span className={`ml-2 shrink-0 px-2.5 py-1 rounded-lg text-sm font-bold tabular-nums ${healthBadgeClass(t.healthScore)}`}>
                  {t.healthScore}
                </span>
              </div>

              {/* Stats row */}
              <div className="flex items-center gap-4 mb-4">
                <div className="text-center">
                  <p className={`text-lg font-bold tabular-nums ${t.openFlagCount > 0 ? 'text-red-600' : 'text-gray-900'}`}>
                    {t.openFlagCount}
                  </p>
                  <p className="text-xs text-gray-400">öppna</p>
                </div>
                <div className="text-center">
                  <p className={`text-lg font-bold tabular-nums ${t.criticalCount > 0 ? 'text-red-700' : 'text-gray-900'}`}>
                    {t.criticalCount}
                  </p>
                  <p className="text-xs text-gray-400">kritiska</p>
                </div>
                <div className="text-center ml-auto text-right">
                  <p className="text-xs text-gray-400">Senast skannad</p>
                  <p className="text-xs font-medium text-gray-600 mt-0.5">
                    {t.lastSync
                      ? new Date(t.lastSync).toLocaleDateString('sv-SE')
                      : 'Aldrig'}
                  </p>
                </div>
              </div>

              {/* Actions */}
              <div className="flex gap-2">
                <Link
                  href={`/dashboard?tenant=${t.id}`}
                  className="flex-1 text-center px-3 py-1.5 text-xs font-medium rounded-lg bg-[#1A3C8F] text-white hover:bg-blue-800 transition-colors"
                >
                  Visa dashboard
                </Link>
                <Link
                  href={`/dashboard/flags?tenant=${t.id}`}
                  className="flex-1 text-center px-3 py-1.5 text-xs font-medium rounded-lg bg-gray-50 border border-gray-200 text-gray-700 hover:bg-gray-100 transition-colors"
                >
                  Flaggor
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
