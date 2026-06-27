'use client'

import { useState } from 'react'

export type UserSummary = {
  email: string
  displayName: string
  siteCount: number
  maxLevel: 'owner' | 'write' | 'read'
  flagCount: number
  details: Array<{
    siteName: string
    siteUrl: string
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

export function UsersTable({ users }: { users: UserSummary[] }) {
  const [search, setSearch] = useState('')
  const [expanded, setExpanded] = useState<string | null>(null)

  const filtered = users.filter(
    (u) =>
      u.displayName.toLowerCase().includes(search.toLowerCase()) ||
      u.email.toLowerCase().includes(search.toLowerCase()),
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
          placeholder="Sök på namn eller e-post…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full pl-9 pr-4 py-2.5 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1A3C8F]/40 focus:border-[#1A3C8F]"
        />
      </div>

      {filtered.length === 0 ? (
        <div className="text-center py-12 text-gray-400">
          <p className="text-lg font-medium">Inga användare hittades</p>
          {search && <p className="text-sm mt-1">Prova ett annat sökord.</p>}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b-2 border-gray-100">
                {['Användare', 'Webbplatser', 'Behörighet', 'Flaggor', ''].map((h) => (
                  <th key={h} className="px-4 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wide">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((user) => (
                <>
                  <tr
                    key={user.email}
                    className="border-b border-gray-100 hover:bg-gray-50/60 transition-colors"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center text-sm font-semibold text-blue-700 shrink-0">
                          {(user.displayName || user.email).charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-gray-900 truncate">{user.displayName}</p>
                          <p className="text-xs text-gray-400 truncate">{user.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-700 tabular-nums">
                      {user.siteCount}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded text-xs font-semibold ${LEVEL_BADGE[user.maxLevel] ?? LEVEL_BADGE.read}`}>
                        {LEVEL_LABEL[user.maxLevel] ?? user.maxLevel}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {user.flagCount > 0 ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-700">
                          <span className="w-1.5 h-1.5 rounded-full bg-red-500 inline-block" />
                          {user.flagCount}
                        </span>
                      ) : (
                        <span className="text-sm text-gray-300">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => setExpanded(expanded === user.email ? null : user.email)}
                        className="text-xs font-medium text-[#1A3C8F] hover:underline"
                      >
                        {expanded === user.email ? 'Dölj' : 'Visa behörigheter'}
                      </button>
                    </td>
                  </tr>

                  {expanded === user.email && (
                    <tr key={`${user.email}-detail`} className="bg-blue-50/30">
                      <td colSpan={5} className="px-8 py-4">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="border-b border-blue-100">
                              <th className="pb-2 text-xs font-semibold text-gray-400 uppercase tracking-wide text-left">Webbplats</th>
                              <th className="pb-2 text-xs font-semibold text-gray-400 uppercase tracking-wide text-left">Behörighet</th>
                              <th className="pb-2 text-xs font-semibold text-gray-400 uppercase tracking-wide text-left">Arv</th>
                            </tr>
                          </thead>
                          <tbody>
                            {user.details.map((d, i) => (
                              <tr key={i} className="border-b border-blue-100/50 last:border-0">
                                <td className="py-2 pr-4">
                                  {d.siteUrl ? (
                                    <a href={d.siteUrl} target="_blank" rel="noopener noreferrer" className="text-[#1A3C8F] hover:underline font-medium">
                                      {d.siteName}
                                    </a>
                                  ) : (
                                    <span className="font-medium text-gray-700">{d.siteName}</span>
                                  )}
                                </td>
                                <td className="py-2 pr-4">
                                  <span className={`px-2 py-0.5 rounded text-xs font-semibold ${LEVEL_BADGE[d.level] ?? LEVEL_BADGE.read}`}>
                                    {LEVEL_LABEL[d.level] ?? d.level}
                                  </span>
                                </td>
                                <td className="py-2 text-xs text-gray-400">
                                  {d.isInherited ? 'Ärvt' : 'Direkt'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </td>
                    </tr>
                  )}
                </>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-xs text-gray-400">
        Visar {filtered.length} av {users.length} användare
      </p>
    </div>
  )
}
