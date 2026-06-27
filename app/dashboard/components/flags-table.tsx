'use client'

import { useState, useTransition } from 'react'
import { resolveFlag, exceptionFlag } from '../actions'
import { FLAG_TYPE_LABEL } from '../../../lib/utils/tenant'

export interface Flag {
  id: string
  flag_type: string
  severity: 'critical' | 'high' | 'medium' | 'low'
  principal_display_name: string | null
  principal_email: string | null
  site_display_name: string | null
  created_at: string
  status: string
}

type ModalState = {
  type: 'resolve' | 'exception'
  flagId: string
  flagLabel: string
} | null

const SEVERITY_BADGE: Record<string, string> = {
  critical: 'bg-red-100 text-red-700 border border-red-200',
  high:     'bg-orange-100 text-orange-700 border border-orange-200',
  medium:   'bg-amber-100 text-amber-700 border border-amber-200',
  low:      'bg-blue-100 text-blue-700 border border-blue-200',
}

const SEVERITY_LABEL: Record<string, string> = {
  critical: 'Kritisk',
  high:     'Hög',
  medium:   'Medel',
  low:      'Låg',
}

function FlagRow({
  flag,
  onResolve,
  onException,
}: {
  flag: Flag
  onResolve: (flag: Flag) => void
  onException: (flag: Flag) => void
}) {
  return (
    <tr className="border-b border-gray-100 hover:bg-gray-50/60 transition-colors">
      <td className="px-4 py-3">
        <span className={`inline-block px-2 py-0.5 rounded text-xs font-semibold uppercase tracking-wide ${SEVERITY_BADGE[flag.severity] ?? SEVERITY_BADGE.low}`}>
          {SEVERITY_LABEL[flag.severity] ?? flag.severity}
        </span>
      </td>
      <td className="px-4 py-3 text-sm text-gray-700">
        {FLAG_TYPE_LABEL[flag.flag_type] ?? flag.flag_type}
      </td>
      <td className="px-4 py-3 text-sm text-gray-600 max-w-[180px] truncate">
        {flag.site_display_name ?? <span className="text-gray-300">—</span>}
      </td>
      <td className="px-4 py-3 text-sm text-gray-600">
        <span className="block font-medium">{flag.principal_display_name ?? '—'}</span>
        {flag.principal_email && (
          <span className="text-xs text-gray-400">{flag.principal_email}</span>
        )}
      </td>
      <td className="px-4 py-3 text-sm text-gray-400">
        {new Date(flag.created_at).toLocaleDateString('sv-SE')}
      </td>
      <td className="px-4 py-3">
        <div className="flex gap-2">
          <button
            onClick={() => onResolve(flag)}
            className="px-2.5 py-1 text-xs font-medium rounded bg-green-50 text-green-700 border border-green-200 hover:bg-green-100 transition-colors"
          >
            Åtgärda
          </button>
          <button
            onClick={() => onException(flag)}
            className="px-2.5 py-1 text-xs font-medium rounded bg-gray-50 text-gray-600 border border-gray-200 hover:bg-gray-100 transition-colors"
          >
            Undantag
          </button>
        </div>
      </td>
    </tr>
  )
}

export function FlagsTable({ flags }: { flags: Flag[] }) {
  const [modal, setModal] = useState<ModalState>(null)
  const [note, setNote] = useState('')
  const [isPending, startTransition] = useTransition()

  function openResolve(flag: Flag) {
    setNote('')
    setModal({ type: 'resolve', flagId: flag.id, flagLabel: FLAG_TYPE_LABEL[flag.flag_type] ?? flag.flag_type })
  }

  function openException(flag: Flag) {
    setNote('')
    setModal({ type: 'exception', flagId: flag.id, flagLabel: FLAG_TYPE_LABEL[flag.flag_type] ?? flag.flag_type })
  }

  function closeModal() {
    setModal(null)
    setNote('')
  }

  function handleSubmit() {
    if (!modal || isPending) return
    startTransition(async () => {
      if (modal.type === 'resolve') {
        await resolveFlag(modal.flagId, note || undefined)
      } else {
        await exceptionFlag(modal.flagId, note || undefined)
      }
      closeModal()
    })
  }

  if (flags.length === 0) {
    return (
      <div className="text-center py-12 text-gray-400">
        <p className="text-lg font-medium">Inga öppna flaggor</p>
        <p className="text-sm mt-1">Kör en skanning för att kontrollera behörigheter.</p>
      </div>
    )
  }

  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b-2 border-gray-100">
              {['Allvarlighet', 'Typ', 'Resurs', 'Användare', 'Hittad', 'Åtgärd'].map((h) => (
                <th key={h} className="px-4 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wide">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {flags.map((flag) => (
              <FlagRow
                key={flag.id}
                flag={flag}
                onResolve={openResolve}
                onException={openException}
              />
            ))}
          </tbody>
        </table>
      </div>

      {modal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={closeModal}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl w-full max-w-md"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 pt-6 pb-4">
              <h3 className="text-base font-semibold text-gray-900">
                {modal.type === 'resolve' ? 'Markera som åtgärdad' : 'Lägg till undantag'}
              </h3>
              <p className="text-sm text-gray-500 mt-0.5">{modal.flagLabel}</p>
            </div>
            <div className="px-6 pb-2">
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Anteckning (valfri)…"
                rows={3}
                className="w-full border border-gray-200 rounded-lg px-3 py-2.5 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-[#1A3C8F]/40 focus:border-[#1A3C8F]"
              />
            </div>
            <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-gray-100">
              <button
                onClick={closeModal}
                className="px-4 py-2 text-sm text-gray-600 hover:text-gray-900 rounded-lg hover:bg-gray-100 transition-colors"
              >
                Avbryt
              </button>
              <button
                onClick={handleSubmit}
                disabled={isPending}
                className="px-5 py-2 text-sm font-medium rounded-lg bg-[#1A3C8F] text-white hover:bg-blue-800 disabled:opacity-50 transition-colors"
              >
                {isPending ? 'Sparar…' : 'Bekräfta'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
