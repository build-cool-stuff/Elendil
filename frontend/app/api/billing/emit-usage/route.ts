import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createServerClient } from '@/lib/supabase/server'
import { sendUsageEvent, USAGE_EVENT_COLUMNS, type UsageEvent } from '@/lib/stripe/billing'

const bodySchema = z.object({ event_id: z.string().regex(/^[0-9a-f]{32}$/) })

/**
 * POST /api/billing/emit-usage
 * Internal. Sends one queued usage event to Stripe. The Edge scan handler
 * writes the row first, so a failure here is picked up by the retry job.
 * Protected by the INTERNAL_API_KEY header.
 */
export async function POST(request: NextRequest) {
  const expectedKey = process.env.INTERNAL_API_KEY
  if (!expectedKey || request.headers.get('x-internal-api-key') !== expectedKey) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid body' }, { status: 400 })
  }

  const { data: event, error } = await createServerClient()
    .from('scan_usage_events')
    .select(USAGE_EVENT_COLUMNS)
    .eq('idempotency_key', `scan_${parsed.data.event_id}`)
    .in('status', ['pending', 'failed'])
    .maybeSingle()

  if (error) {
    return NextResponse.json({ error: 'Lookup failed' }, { status: 500 })
  }
  if (!event) {
    return NextResponse.json({ success: true, skipped: true })
  }

  const status = await sendUsageEvent(event as UsageEvent)
  return NextResponse.json({ success: status === 'sent', status })
}
