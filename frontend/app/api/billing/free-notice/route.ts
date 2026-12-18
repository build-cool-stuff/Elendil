import { NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { createServerClient } from '@/lib/supabase/server'

/**
 * POST /api/billing/free-notice
 * Remember that the free months message was closed, so it shows once per
 * account and not once per device.
 */
export async function POST() {
  const { userId } = await auth()
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { error } = await createServerClient()
    .from('users')
    .update({ free_notice_seen_at: new Date().toISOString() })
    .eq('clerk_id', userId)
    .is('free_notice_seen_at', null)
  if (error) {
    console.error('[Billing] Free notice not saved:', error.message)
    return NextResponse.json({ error: 'Not saved' }, { status: 500 })
  }
  return NextResponse.json({ success: true })
}
