'use client'

import { useRouter } from 'next/navigation'

interface Tenant {
  id: string
  display_name: string
}

export function TenantSelector({
  tenants,
  selectedId,
}: {
  tenants: Tenant[]
  selectedId: string
}) {
  const router = useRouter()

  return (
    <div className="bg-white rounded-xl border border-blue-100 shadow-sm p-4">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <span className="text-xs font-semibold uppercase tracking-wide text-gray-400 whitespace-nowrap">
          Administrerar klient
        </span>
        <select
          value={selectedId}
          onChange={(e) => router.push(`/dashboard?tenant=${e.target.value}`)}
          className="flex-1 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-900 shadow-sm focus:border-[#1A3C8F] focus:outline-none focus:ring-1 focus:ring-[#1A3C8F]"
        >
          {tenants.map((t) => (
            <option key={t.id} value={t.id}>
              {t.display_name}
            </option>
          ))}
        </select>
      </div>
    </div>
  )
}
