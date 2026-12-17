import { NextRequest, NextResponse } from 'next/server'
import { retryUsageEvents } from '@/lib/stripe/billing'

export const maxDuration = 60

/**
 * GET /api/cron/retry-usage
 * Retries queued usage events. Runs daily through Vercel Cron, which sends
 * CRON_SECRET as a bearer token. /api/billing/status also retries per user.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const result = await retryUsageEvents(100)
    console.log('[Cron] Retry results:', result)
    return NextResponse.json(result)
  } catch (err) {
    console.error('[Cron] Retry failed:', err)
    return NextResponse.json({ error: 'Retry failed' }, { status: 500 })
  }
}
