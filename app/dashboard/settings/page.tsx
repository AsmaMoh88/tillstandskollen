import { redirect } from 'next/navigation'
import { auth } from '../../../auth'

export default async function SettingsPage() {
  const session = await auth()
  if (!session?.user) redirect('/')

  return (
    <div className="p-6 max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-gray-900">Inställningar</h1>
        <p className="text-sm text-gray-400 mt-0.5">Hantera dina kontoinställningar</p>
      </div>

      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6">
        <h2 className="text-base font-semibold text-gray-900 mb-4">Konto</h2>
        <div className="space-y-3">
          <div>
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Namn</p>
            <p className="text-sm text-gray-700">{session.user.name ?? '—'}</p>
          </div>
          <div>
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">E-post</p>
            <p className="text-sm text-gray-700">{session.user.email ?? '—'}</p>
          </div>
          <div>
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Roll</p>
            <p className="text-sm text-gray-700 capitalize">{session.role ?? 'user'}</p>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6">
        <h2 className="text-base font-semibold text-gray-900 mb-2">Skanningsschema</h2>
        <p className="text-sm text-gray-400">Automatiska skanningar är inte tillgängliga i denna version. Kör skanningar manuellt från översiktssidan.</p>
      </div>
    </div>
  )
}
