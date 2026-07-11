import { auth } from '../../auth'
import { supabaseAdmin } from '../supabase/server'

export { FLAG_TYPE_LABEL, SEVERITY_LABEL } from './labels'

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

