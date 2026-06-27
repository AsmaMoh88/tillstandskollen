export {}

declare module 'next-auth' {
  interface Session {
    accessToken: string
    tenantId: string
    role: string
  }
}

declare module '@auth/core/jwt' {
  interface JWT {
    accessToken?: string
    tenantId?: string
    role?: string
  }
}
