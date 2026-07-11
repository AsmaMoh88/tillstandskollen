import { redirect } from 'next/navigation'
import { auth } from '../../../auth'
import { supabaseAdmin } from '../../../lib/supabase/server'

const ACTION_LABEL: Record<string, string> = {
  flag_resolved:  'Flagga åtgärdad',
  flag_exception: 'Undantag tillagt',
  scan_started:   'Skanning startad',
  scan_completed: 'Skanning klar',
}

export default async function AuditPage() {
  const session = await auth()
  if (!session?.user || session.role !== 'maq_admin') redirect('/dashboard')

  const { data: logs } = await supabaseAdmin
    .from('audit_log')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200)

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-xl font-semibold text-gray-900">Granskningslogg</h1>
        <p className="text-sm text-gray-400 mt-0.5">
          Senaste {(logs ?? []).length} händelser
        </p>
      </div>

      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        {!logs || logs.length === 0 ? (
          <div className="text-center py-12 text-gray-400">
            <p className="text-lg font-medium">Inga händelser loggade ännu</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b-2 border-gray-100">
                  {['Tid', 'Händelse', 'Utförd av', 'Flagg-ID', 'Anteckning'].map((h) => (
                    <th key={h} className="px-4 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wide">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {logs.map((log: Record<string, unknown>) => (
                  <tr
                    key={log.id as string}
                    className="border-b border-gray-100 last:border-0 hover:bg-gray-50/60 transition-colors"
                  >
                    <td className="px-4 py-3 text-sm text-gray-400 whitespace-nowrap">
                      {new Date(log.created_at as string).toLocaleString('sv-SE', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-block px-2 py-0.5 rounded text-xs font-semibold ${
                        (log.action as string) === 'flag_resolved'
                          ? 'bg-green-100 text-green-700'
                          : (log.action as string) === 'flag_exception'
                          ? 'bg-gray-100 text-gray-600'
                          : 'bg-blue-100 text-blue-700'
                      }`}>
                        {ACTION_LABEL[log.action as string] ?? (log.action as string)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-600">
                      {(log.actor_email as string) ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-400 font-mono truncate max-w-[150px]">
                      {(log.flag_id as string)?.slice(0, 8) ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-500 max-w-xs truncate">
                      {(log.details as string) ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
