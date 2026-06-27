'use server'

import { revalidatePath } from 'next/cache'
import { auth } from '../../auth'
import { supabaseAdmin } from '../../lib/supabase/server'

export async function resolveFlag(flagId: string, note?: string) {
  const session = await auth()
  if (!session?.user?.email) throw new Error('Unauthorized')

  await supabaseAdmin
    .from('flags')
    .update({ status: 'resolved', resolved_at: new Date().toISOString() })
    .eq('id', flagId)

  await supabaseAdmin.from('audit_log').insert({
    action: 'flag_resolved',
    actor_email: session.user.email,
    flag_id: flagId,
    ...(note ? { details: note } : {}),
  })

  revalidatePath('/dashboard')
  revalidatePath('/dashboard/flags')
}

export async function exceptionFlag(flagId: string, note?: string) {
  const session = await auth()
  if (!session?.user?.email) throw new Error('Unauthorized')

  await supabaseAdmin
    .from('flags')
    .update({ status: 'exception', resolved_at: new Date().toISOString() })
    .eq('id', flagId)

  await supabaseAdmin.from('audit_log').insert({
    action: 'flag_exception',
    actor_email: session.user.email,
    flag_id: flagId,
    ...(note ? { details: note } : {}),
  })

  revalidatePath('/dashboard')
  revalidatePath('/dashboard/flags')
}
