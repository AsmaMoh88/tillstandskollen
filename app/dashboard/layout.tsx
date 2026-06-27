import { redirect } from 'next/navigation'
import { Suspense } from 'react'
import { auth } from '../../auth'
import { Sidebar } from './components/sidebar'

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const session = await auth()
  if (!session?.user) redirect('/')

  return (
    <div className="flex min-h-screen bg-gray-50">
      <Suspense fallback={<div className="w-60 shrink-0 bg-[#1A3C8F]" />}>
        <Sidebar
          role={session.role ?? 'user'}
          userName={session.user.name ?? ''}
          userEmail={session.user.email ?? ''}
        />
      </Suspense>
      <div className="flex-1 min-w-0 overflow-auto">
        {children}
      </div>
    </div>
  )
}
