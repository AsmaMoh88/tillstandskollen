import { signIn } from '../auth'

interface PageProps {
  searchParams: Promise<{ error?: string }>
}

export default async function LoginPage({ searchParams }: PageProps) {
  const { error } = await searchParams

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#1A3C8F] px-4">
      <div className="w-full max-w-sm flex flex-col items-center gap-8">
        {/* Logo / Brand */}
        <div className="text-center">
          <h1 className="text-4xl font-bold text-white tracking-tight">
            Tillståndskollen
          </h1>
          <p className="mt-3 text-blue-200 text-base">
            Alltid koll på vem som har tillgång till vad
          </p>
        </div>

        {/* Organisation not registered */}
        {error === 'access_denied' && (
          <div className="w-full bg-red-50 border border-red-200 rounded-xl px-5 py-4 text-sm text-red-800 text-center leading-relaxed">
            Din organisation har inte tillgång till Tillståndskollen.
            <br />
            Kontakta MAQ Techs på{' '}
            <a
              href="mailto:support@maqtechs.com"
              className="font-semibold underline hover:text-red-900"
            >
              support@maqtechs.com
            </a>
          </div>
        )}

        {/* User not pre-approved */}
        {error === 'user_not_approved' && (
          <div className="w-full bg-red-50 border border-red-200 rounded-xl px-5 py-4 text-sm text-red-800 text-center leading-relaxed">
            Ditt konto har inte tillgång till Tillståndskollen.
            <br />
            Kontakta MAQ Techs på{' '}
            <a
              href="mailto:support@maqtechs.com"
              className="font-semibold underline hover:text-red-900"
            >
              support@maqtechs.com
            </a>
          </div>
        )}

        {/* Login card */}
        <div className="w-full bg-white rounded-2xl shadow-xl p-8 flex flex-col items-center gap-6">
          <div className="text-center">
            <p className="text-gray-600 text-sm">
              Logga in med ditt Microsoft 365-konto för att komma igång.
            </p>
          </div>

          <form
            action={async () => {
              'use server'
              await signIn('microsoft-entra-id', { redirectTo: '/dashboard' })
            }}
            className="w-full"
          >
            <button
              type="submit"
              className="w-full flex items-center justify-center gap-3 px-5 py-3 rounded-xl text-sm font-semibold text-white bg-[#1A3C8F] hover:bg-[#163272] active:bg-[#122a5c] transition-colors"
            >
              {/* Microsoft logo */}
              <svg
                width="20"
                height="20"
                viewBox="0 0 21 21"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <rect x="1" y="1" width="9" height="9" fill="#F25022" />
                <rect x="11" y="1" width="9" height="9" fill="#7FBA00" />
                <rect x="1" y="11" width="9" height="9" fill="#00A4EF" />
                <rect x="11" y="11" width="9" height="9" fill="#FFB900" />
              </svg>
              Logga in med Microsoft
            </button>
          </form>
        </div>
      </div>

      {/* Footer */}
      <footer className="absolute bottom-6 text-center text-blue-300 text-xs">
        Byggt av MAQ Techs AB &middot; maqtechs.com
      </footer>
    </div>
  )
}
