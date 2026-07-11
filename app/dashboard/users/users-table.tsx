'use client'

import { useState } from 'react'

export type UserSummary = {
  email: string
  displayName: string
  siteCount: number
  maxLevel: 'owner' | 'write' | 'read'
  accountStatus: 'active' | 'disabled' | 'guest'
  flagCount: number
  details: Array<{
    siteName: string
    siteUrl: string
    level: string
    isInherited: boolean
  }>
}

const LEVEL_BADGE: Record<string, string> = {
  owner: 'bg-red-100 text-red-700 border border-red-200',
  write: 'bg-amber-100 text-amber-700 border border-amber-200',
  read:  'bg-blue-100 text-blue-700 border border-blue-200',
}

const LEVEL_LABEL: Record<string, string> = {
  owner: 'Ägare',
  write: 'Skriv',
  read:  'Läs',
}

const STATUS_BADGE: Record<UserSummary['accountStatus'], string> = {
  active:   'bg-green-100 text-green-700 border border-green-200',
  disabled: 'bg-red-100 text-red-700 border border-red-200',
  guest:    'bg-amber-100 text-amber-700 border border-amber-200',
}

const STATUS_LABEL: Record<UserSummary['accountStatus'], string> = {
  active:   'Aktiv',
  disabled: 'Inaktiverad',
  guest:    'Gäst',
}

function Initials({ name }: { name: string }) {
  const parts = name.trim().split(/\s+/)
  const letters = parts.length >= 2
    ? parts[0][0] + parts[parts.length - 1][0]
    : name.slice(0, 2)
  return letters.toUpperCase()
}

function AvatarColors(email: string) {
  const colors = [
    'bg-blue-100 text-blue-700',
    'bg-purple-100 text-purple-700',
    'bg-teal-100 text-teal-700',
    'bg-indigo-100 text-indigo-700',
    'bg-pink-100 text-pink-700',
  ]
  let hash = 0
  for (const c of email) hash = (hash * 31 + c.charCodeAt(0)) & 0xffff
  return colors[hash % colors.length]
}

// ─── Details modal ──────────────────────────────────────────────────────────────

function UserModal({ user, onClose }: { user: UserSummary; onClose: () => void }) {
  const avatarColor = AvatarColors(user.email)

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between px-6 pt-6 pb-4 border-b border-gray-100">
          <div className="flex items-center gap-4">
            <div className={`w-12 h-12 rounded-full flex items-center justify-center text-base font-bold shrink-0 ${avatarColor}`}>
              <Initials name={user.displayName} />
            </div>
            <div>
              <h2 className="text-base font-semibold text-gray-900">{user.displayName}</h2>
              <p className="text-sm text-gray-500">{user.email}</p>
              <div className="flex items-center gap-2 mt-1.5">
                <span className={`px-2 py-0.5 rounded text-xs font-semibold ${STATUS_BADGE[user.accountStatus]}`}>
                  {STATUS_LABEL[user.accountStatus]}
                </span>
                <span className={`px-2 py-0.5 rounded text-xs font-semibold ${LEVEL_BADGE[user.maxLevel]}`}>
                  Högst: {LEVEL_LABEL[user.maxLevel]}
                </span>
                <span className="text-xs text-gray-400">{user.siteCount} webbplats{user.siteCount !== 1 ? 'er' : ''}</span>
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 rounded-lg p-1.5 hover:bg-gray-100 transition-colors"
            aria-label="Stäng"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Warnings */}
        {user.accountStatus === 'disabled' && (
          <div className="mx-6 mt-4 flex items-start gap-3 px-4 py-3 rounded-xl bg-red-50 border border-red-200">
            <svg className="w-5 h-5 text-red-600 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
            </svg>
            <div>
              <p className="text-sm font-semibold text-red-800">Kontot är inaktiverat i Azure AD</p>
              <p className="text-xs text-red-700 mt-0.5">Detta konto är inaktiverat men har fortfarande åtkomst till {user.siteCount} webbplats{user.siteCount !== 1 ? 'er' : ''}. Åtkomsten bör tas bort omgående.</p>
            </div>
          </div>
        )}
        {user.accountStatus === 'guest' && (
          <div className="mx-6 mt-4 flex items-start gap-3 px-4 py-3 rounded-xl bg-amber-50 border border-amber-200">
            <svg className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" />
            </svg>
            <div>
              <p className="text-sm font-semibold text-amber-800">Extern gästanvändare</p>
              <p className="text-xs text-amber-700 mt-0.5">Extern gäst med åtkomst till {user.siteCount} webbplats{user.siteCount !== 1 ? 'er' : ''}. Kontrollera att åtkomsten är affärsmässigt motiverad.</p>
            </div>
          </div>
        )}

        {/* Permissions table */}
        <div className="px-6 pt-4 pb-1">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">
            Behörigheter ({user.details.length})
          </p>
        </div>
        <div className="flex-1 overflow-y-auto px-6 pb-6">
          {user.details.length === 0 ? (
            <p className="text-sm text-gray-400 py-4">Inga behörigheter hittades.</p>
          ) : (
            <table className="w-full text-sm mt-2">
              <thead>
                <tr className="border-b-2 border-gray-100">
                  <th className="pb-2 text-xs font-semibold text-gray-400 uppercase tracking-wide text-left">Webbplats</th>
                  <th className="pb-2 text-xs font-semibold text-gray-400 uppercase tracking-wide text-left">Behörighet</th>
                  <th className="pb-2 text-xs font-semibold text-gray-400 uppercase tracking-wide text-left">Typ</th>
                </tr>
              </thead>
              <tbody>
                {user.details.map((d, i) => (
                  <tr key={i} className="border-b border-gray-50 hover:bg-gray-50/50 transition-colors">
                    <td className="py-2.5 pr-4">
                      {d.siteUrl ? (
                        <a
                          href={d.siteUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-medium text-[#1A3C8F] hover:underline flex items-center gap-1"
                        >
                          {d.siteName}
                          <svg className="w-3 h-3 opacity-50" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 6H5.25A2.25 2.25 0 003 8.25v10.5A2.25 2.25 0 005.25 21h10.5A2.25 2.25 0 0018 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" />
                          </svg>
                        </a>
                      ) : (
                        <span className="font-medium text-gray-700">{d.siteName}</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-4">
                      <span className={`px-2 py-0.5 rounded text-xs font-semibold ${LEVEL_BADGE[d.level] ?? LEVEL_BADGE.read}`}>
                        {LEVEL_LABEL[d.level] ?? d.level}
                      </span>
                    </td>
                    <td className="py-2.5 text-xs text-gray-400">
                      {d.isInherited ? 'Ärvt' : 'Direkt'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  )
}

// ─── Main table ─────────────────────────────────────────────────────────────────

export function UsersTable({ users }: { users: UserSummary[] }) {
  const [search, setSearch]           = useState('')
  const [selectedUser, setSelectedUser] = useState<UserSummary | null>(null)

  const filtered = users.filter(
    (u) =>
      u.displayName.toLowerCase().includes(search.toLowerCase()) ||
      u.email.toLowerCase().includes(search.toLowerCase()),
  )

  return (
    <>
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
                  {['Användare', 'Webbplatser', 'Behörighet', 'Kontostatus', 'Flaggor', ''].map((h) => (
                    <th key={h} className="px-4 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wide whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((user) => {
                  const avatarColor = AvatarColors(user.email)
                  return (
                    <tr
                      key={user.email}
                      className="border-b border-gray-100 hover:bg-gray-50/60 transition-colors"
                    >
                      {/* Användare */}
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${avatarColor}`}>
                            <Initials name={user.displayName} />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-gray-900 truncate max-w-[180px]">{user.displayName}</p>
                            <p className="text-xs text-gray-400 truncate max-w-[180px]">{user.email}</p>
                          </div>
                        </div>
                      </td>

                      {/* Webbplatser */}
                      <td className="px-4 py-3 text-sm text-gray-700 tabular-nums">
                        {user.siteCount}
                      </td>

                      {/* Behörighet */}
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded text-xs font-semibold ${LEVEL_BADGE[user.maxLevel] ?? LEVEL_BADGE.read}`}>
                          {LEVEL_LABEL[user.maxLevel] ?? user.maxLevel}
                        </span>
                      </td>

                      {/* Kontostatus */}
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded text-xs font-semibold ${STATUS_BADGE[user.accountStatus]}`}>
                          {STATUS_LABEL[user.accountStatus]}
                        </span>
                      </td>

                      {/* Flaggor */}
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

                      {/* Actions */}
                      <td className="px-4 py-3">
                        <button
                          onClick={() => setSelectedUser(user)}
                          className="text-xs font-medium px-3 py-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 hover:border-[#1A3C8F] hover:text-[#1A3C8F] transition-colors whitespace-nowrap"
                        >
                          Visa behörigheter
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        <p className="text-xs text-gray-400">
          Visar {filtered.length} av {users.length} användare
        </p>
      </div>

      {/* Details modal */}
      {selectedUser && (
        <UserModal user={selectedUser} onClose={() => setSelectedUser(null)} />
      )}
    </>
  )
}
