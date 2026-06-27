import { auth } from '../../auth'
import { supabaseAdmin } from '../supabase/server'

export type TenantRow = {
  id: string
  tenant_id: string
  display_name: string | null
  domain: string | null
  status: string | null
}

export async function resolveTenant(tenantParam?: string): Promise<TenantRow | null> {
  const session = await auth()
  if (!session?.user) return null

  if (session.role === 'maq_admin' && tenantParam) {
    const { data } = await supabaseAdmin
      .from('tenants')
      .select('id, tenant_id, display_name, domain, status')
      .eq('id', tenantParam)
      .single()
    return data as TenantRow | null
  }

  const { data } = await supabaseAdmin
    .from('tenants')
    .select('id, tenant_id, display_name, domain, status')
    .eq('tenant_id', session.tenantId ?? '')
    .single()
  return data as TenantRow | null
}

export const FLAG_TYPE_LABEL: Record<string, string> = {
  disabled_user_access: 'Inaktivt konto med åtkomst',
  former_employee:      'Tidigare anställd med åtkomst',
  orphaned_permission:  'Föräldralös behörighet',
  stale_guest_access:   'Inaktiv gäst',
  guest_access:         'Extern gäst med åtkomst',
  broken_inheritance:   'Bruten arv',
  over_privileged:      'Överdriven behörighet',
  external_sharing:     'Extern delning',
}

export const SEVERITY_LABEL: Record<string, string> = {
  critical: 'Kritisk',
  high:     'Hög',
  medium:   'Medel',
  low:      'Låg',
}
