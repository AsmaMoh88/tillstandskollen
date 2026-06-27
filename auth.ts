import NextAuth from 'next-auth'
import MicrosoftEntraID from 'next-auth/providers/microsoft-entra-id'
import { supabaseAdmin } from './lib/supabase/server'

const MAQ_ADMIN_EMAIL = 'asma@maqtechs.com'

function isMaqAdmin(email: string | null | undefined): boolean {
  return (email ?? '').toLowerCase() === MAQ_ADMIN_EMAIL
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  secret: process.env.NEXTAUTH_SECRET,
  trustHost: true,
  pages: {
    signIn: '/',
  },
  providers: [
    MicrosoftEntraID({
      clientId: process.env.AZURE_AD_CLIENT_ID!,
      clientSecret: process.env.AZURE_AD_CLIENT_SECRET!,
      authorization: {
        params: {
          scope:
            'openid profile email offline_access Sites.Read.All User.Read.All Directory.Read.All GroupMember.Read.All',
        },
      },
    }),
  ],
  callbacks: {
    async jwt({ token, account, profile, user }) {
      if (account && profile) {
        token.accessToken = account.access_token
        token.tenantId = (profile as { tid?: string }).tid ?? ''
        token.role = isMaqAdmin(user?.email) ? 'maq_admin' : 'user'
      }
      return token
    },

    async session({ session, token }) {
      session.accessToken = token.accessToken ?? ''
      session.tenantId = token.tenantId ?? ''
      session.role = token.role ?? 'user'
      return session
    },

    async signIn({ user, account, profile }) {
      if (!account || !profile || !user.email) return true

      const msTenantId = (profile as { tid?: string }).tid
      const emailDomain = user.email.toLowerCase().split('@')[1]
      const displayName =
        (profile as { name?: string }).name ?? user.name ?? user.email

      // MAQ admin: always allowed; auto-create in tenant_users if a MAQ tenant exists
      if (isMaqAdmin(user.email)) {
        console.log('[auth] signIn: MAQ admin →', user.email)
        let maqTenantId: string | null = null
        if (msTenantId) {
          const { data } = await supabaseAdmin
            .from('tenants')
            .select('id')
            .eq('tenant_id', msTenantId)
            .maybeSingle()
          maqTenantId = data?.id ?? null
        }
        if (!maqTenantId) {
          const { data } = await supabaseAdmin
            .from('tenants')
            .select('id')
            .ilike('email_domain', emailDomain)
            .maybeSingle()
          maqTenantId = data?.id ?? null
        }
        if (maqTenantId) {
          try {
            const { data: existing } = await supabaseAdmin
              .from('tenant_users')
              .select('id')
              .eq('tenant_id', maqTenantId)
              .ilike('email', user.email)
              .maybeSingle()
            if (!existing) {
              await supabaseAdmin.from('tenant_users').insert({
                tenant_id: maqTenantId,
                ms_user_id: account.providerAccountId,
                email: user.email.toLowerCase(),
                display_name: displayName,
                role: 'maq_admin',
                is_active: true,
              })
            } else {
              await supabaseAdmin
                .from('tenant_users')
                .update({
                  ms_user_id: account.providerAccountId,
                  role: 'maq_admin',
                  is_active: true,
                })
                .eq('id', existing.id)
            }
          } catch {
            // Don't block MAQ admin sign-in if upsert fails
          }
        }
        return true
      }

      // Step 1: Find the customer tenant
      console.log('[auth] signIn: tenant check', {
        email: user.email,
        msTenantId,
        emailDomain,
      })

      let tenant: { id: string; status: string } | null = null

      if (msTenantId) {
        const { data, error } = await supabaseAdmin
          .from('tenants')
          .select('id, status')
          .eq('tenant_id', msTenantId)
          .single()
        console.log('[auth] tenant_id lookup:', data, error)
        tenant = data
      }

      if (!tenant && emailDomain) {
        const { data, error } = await supabaseAdmin
          .from('tenants')
          .select('id, status')
          .ilike('email_domain', emailDomain)
          .eq('status', 'active')
          .maybeSingle()
        console.log('[auth] email_domain fallback:', {
          emailDomain,
          found: !!data,
          error: error?.message,
        })
        if (!error) tenant = data as typeof tenant
      }

      if (!tenant) {
        console.log('[auth] access denied: no active tenant for', user.email)
        return '/?error=access_denied'
      }

      // Step 2: User must be pre-approved in tenant_users by MAQ Techs
      const { data: tenantUser } = await supabaseAdmin
        .from('tenant_users')
        .select('id, is_active')
        .eq('tenant_id', tenant.id)
        .ilike('email', user.email)
        .maybeSingle()

      console.log('[auth] user check:', {
        email: user.email,
        found: !!tenantUser,
        is_active: tenantUser?.is_active,
      })

      if (!tenantUser || !tenantUser.is_active) {
        console.log('[auth] user not approved:', user.email)
        return '/?error=user_not_approved'
      }

      // Step 3: Refresh ms_user_id and token on each login
      try {
        await supabaseAdmin
          .from('tenant_users')
          .update({
            ms_user_id: account.providerAccountId,
            display_name: displayName,
            access_token: account.access_token,
          })
          .eq('id', tenantUser.id)
      } catch {
        // Don't block sign-in
      }

      return true
    },

    async authorized({ auth: session, request }) {
      if (!session?.user) return false

      const email = session.user.email
      console.log('[proxy] authorized check:', {
        email,
        role: session.role,
        tenantId: session.tenantId,
      })

      // MAQ admin: bypass by role OR email — never block this account
      if (session.role === 'maq_admin' || isMaqAdmin(email)) {
        console.log('[proxy] MAQ admin granted')
        return true
      }

      const tenantId = session.tenantId
      if (!tenantId) {
        console.log('[proxy] no tenantId in session → access_denied')
        return Response.redirect(new URL('/?error=access_denied', request.url))
      }

      // Real-time check: catches tenant deactivations after login
      const { data: tenant, error } = await supabaseAdmin
        .from('tenants')
        .select('*')
        .eq('tenant_id', tenantId)
        .single()

      console.log('[proxy] tenant check result:', tenant, error)

      if (!tenant) {
        return Response.redirect(new URL('/?error=access_denied', request.url))
      }

      return true
    },
  },
})
