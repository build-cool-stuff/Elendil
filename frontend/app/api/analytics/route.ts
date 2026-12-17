import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { z } from 'zod'
import { createServerClient } from '@/lib/supabase/server'
import { ensureUserExists } from '@/lib/supabase/ensure-user'

const querySchema = z.object({
  days: z.coerce.number().int().min(0).max(366).default(30),
  campaign_id: z.string().uuid().optional(),
})

/**
 * GET /api/analytics?days=30&campaign_id=...
 * Scan analytics for the signed-in user. days=0 means all time.
 */
export async function GET(request: NextRequest) {
  const { userId } = await auth()
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const parsed = querySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams))
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid filter' }, { status: 400 })
  }

  const supabaseUserId = await ensureUserExists()
  if (!supabaseUserId) {
    return NextResponse.json({ error: 'Failed to sync user' }, { status: 500 })
  }

  // The function only reads campaigns owned by p_user_id
  const { data, error } = await createServerClient().rpc('get_scan_analytics', {
    p_user_id: supabaseUserId,
    p_days: parsed.data.days,
    p_campaign_id: parsed.data.campaign_id ?? null,
  })

  if (error) {
    console.error('[Analytics] Query failed:', error.message)
    return NextResponse.json({ error: 'Failed to load analytics' }, { status: 500 })
  }

  return NextResponse.json(data)
}
