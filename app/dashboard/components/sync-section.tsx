'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

interface SyncSectionProps {
  lastSync: string | null
  targetTenantId?: string
}

export function SyncSection({ lastSync, targetTenantId }: SyncSectionProps) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<string | null>(null)
  const router = useRouter()

  async function runScan() {
    setLoading(true)
    setError(null)
    setResult(null)

    try {
      const res = await fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetTenantId }),
      })
      const data = await res.json()

      if (!res.ok) {
        setError(data.error ?? 'Skanning misslyckades')
      } else {
        setResult(
          `Skanning klar – ${data.sitesCount} webbplatser, ${data.permissionsCount} behörigheter, ${data.flagsCount} flaggor`
        )
        router.refresh()
      }
    } catch {
      setError('Kunde inte nå servern')
    } finally {
      setLoading(false)
    }
  }

  const lastSyncFormatted = lastSync
    ? new Date(lastSync).toLocaleString('sv-SE')
    : 'Aldrig'

  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-4">
      <div className="flex-1">
        <p className="text-sm text-gray-500">
          Senaste skanning:{' '}
          <span className="font-medium text-gray-700">{lastSyncFormatted}</span>
        </p>
        {result && (
          <p className="text-sm text-green-600 mt-1">{result}</p>
        )}
        {error && (
          <p className="text-sm text-red-600 mt-1">{error}</p>
        )}
      </div>

      <button
        onClick={runScan}
        disabled={loading}
        className="flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold text-white bg-[#1A3C8F] hover:bg-[#163272] disabled:opacity-60 transition-colors"
      >
        {loading && (
          <svg
            className="animate-spin h-4 w-4"
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
          >
            <circle
              className="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="4"
            />
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
            />
          </svg>
        )}
        {loading ? 'Skannar...' : 'Kör skanning'}
      </button>
    </div>
  )
}
