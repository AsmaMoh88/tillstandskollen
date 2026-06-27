'use client'

import { useState } from 'react'

export type SiteSummary = {
  id: string
  siteName: string
  webUrl: string
  syncedAt: string | null
  ownerCount: number
  writeCount: number
  readCount: number
  anyoneCount: number
  flagCount: number
  permissions: Array<{
    principalType: string
    email: string
    name: string
    level: string
    isInherited: boolean
  }>
}

const LEVEL_BADGE: Record<string, string> = {
  owner: 'bg-red-100 text-red-700',
  write: 'bg-amber-100 text-amber-700',
  read:  'bg-blue-100 text-blue-700',
}
const LEVEL_LABEL: Record<string, string> = {
  owner: 'Ägare',
  write: 'Skriv',
  read:  'Läs',
}

function PermBadge({ label, count, className }: { label: string; count: number; className: string }) {
  if (count === 0) return null
  return (
    <div className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold ${className}`}>
      <span>{count}</span>
      <span className="font-normal opacity-75">{label}</span>
    </div>
  )
}

export function SiteList({ sites }: { sites: SiteSummary[] }) {
  const [search, setSearch] = useState('')
  const [expanded, setExpanded] = useState<string | null>(null)

  const filtered = sites.filter(
    (s) =>
      s.siteName.toLowerCase().includes(search.toLowerCase()) ||
      s.webUrl.toLowerCase().includes(search.toLowerCase()),
  )

  return (
    <div className="space-y-4">
      {/* Search */}
      <div className="relative">
        <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
        </svg>
        <input
          type="text"
          placeholder="Sök på webbplats…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full pl-9 pr-4 py-2.5 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1A3C8F]/40 focus:border-[#1A3C8F]"
        />
      </div>

      {filtered.length === 0 ? (
        <div className="text-center py-12 text-gray-400">
          <p className="text-lg font-medium">Inga webbplatser hittades</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((site) => (
            <div key={site.id} className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
              <div className="flex items-center justify-between p-5">
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-gray-900 truncate">{site.siteName}</p>
                  {site.webUrl && (
                    <a
                      href={site.webUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-blue-600 hover:underline truncate block max-w-md"
                    >
                      {site.webUrl}
                    </a>
                  )}
                </div>
                <div className="flex items-center gap-2 ml-4 flex-wrap justify-end">
                  {site.flagCount > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-700">
                      <span className="w-1.5 h-1.5 rounded-full bg-red-500 inline-block" />
                      {site.flagCount} flagga{site.flagCount !== 1 ? 'r' : ''}
                    </span>
                  )}
                  <PermBadge label="ägare" count={site.ownerCount} className="bg-red-50 text-red-600" />
                  <PermBadge label="skriv" count={site.writeCount} className="bg-amber-50 text-amber-600" />
                  <PermBadge label="läs" count={site.readCount} className="bg-blue-50 text-blue-600" />
                  {site.anyoneCount > 0 && (
                    <PermBadge label="extern" count={site.anyoneCount} className="bg-purple-50 text-purple-600" />
                  )}
                  <button
                    onClick={() => setExpanded(expanded === site.id ? null : site.id)}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg bg-gray-50 border border-gray-200 text-gray-600 hover:bg-gray-100 transition-colors ml-2"
                  >
                    {expanded === site.id ? 'Dölj' : 'Visa behörigheter'}
                  </button>
                </div>
              </div>

              {expanded === site.id && (
                <div className="border-t border-gray-100 px-5 pb-5 pt-4">
                  {site.permissions.length === 0 ? (
                    <p className="text-sm text-gray-400 text-center py-4">Inga behörigheter hittades.</p>
                  ) : (
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-gray-100">
                          <th className="pb-2 text-xs font-semibold text-gray-400 uppercase tracking-wide text-left">Namn</th>
                          <th className="pb-2 text-xs font-semibold text-gray-400 uppercase tracking-wide text-left">E-post</th>
                          <th className="pb-2 text-xs font-semibold text-gray-400 uppercase tracking-wide text-left">Typ</th>
                          <th className="pb-2 text-xs font-semibold text-gray-400 uppercase tracking-wide text-left">Behörighet</th>
                          <th className="pb-2 text-xs font-semibold text-gray-400 uppercase tracking-wide text-left">Arv</th>
                        </tr>
                      </thead>
                      <tbody>
                        {site.permissions.map((p, i) => (
                          <tr key={i} className="border-b border-gray-50 last:border-0 hover:bg-gray-50/50">
                            <td className="py-2 pr-3 font-medium text-gray-800">{p.name || '—'}</td>
                            <td className="py-2 pr-3 text-gray-500 text-xs">{p.email || '—'}</td>
                            <td className="py-2 pr-3 text-xs text-gray-400 capitalize">
                              {p.principalType === 'anyone' ? 'extern länk' : p.principalType}
                            </td>
                            <td className="py-2 pr-3">
                              <span className={`px-2 py-0.5 rounded text-xs font-semibold ${LEVEL_BADGE[p.level] ?? LEVEL_BADGE.read}`}>
                                {LEVEL_LABEL[p.level] ?? p.level}
                              </span>
                            </td>
                            <td className="py-2 text-xs text-gray-400">
                              {p.isInherited ? 'Ärvt' : 'Direkt'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <p className="text-xs text-gray-400">
        Visar {filtered.length} av {sites.length} webbplatser
      </p>
    </div>
  )
}
