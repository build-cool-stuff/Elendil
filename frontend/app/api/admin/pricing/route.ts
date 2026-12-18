import { NextRequest, NextResponse } from 'next/server'
import { checkAdminApi } from '@/lib/admin/auth'
import { ORIGINAL_PRICING, getSubscriptionPricing } from '@/lib/billing/pricing'
import { createStripePrices, explainStripeError, getPriceHistory } from '@/lib/stripe/pricing'
import { createServerClient } from '@/lib/supabase/server'
import { priceChangeSchema } from '@/lib/validation/pricing'

// Cold start + several Stripe calls
export const maxDuration = 30

async function loadPricing() {
  const [history, { data: subscriptions, error }] = await Promise.all([
    getPriceHistory(),
    createServerClient()
      .from('billing_subscriptions')
      .select('flat_monthly_aud, per_scan_aud')
      .in('status', ['active', 'trialing', 'past_due']),
  ])
  if (error) throw new Error(error.message)

  const current = history[0] ?? ORIGINAL_PRICING
  const onOtherPrice = subscriptions.filter((row) => {
    const pricing = getSubscriptionPricing(row)
    return (
      pricing.flat_monthly_aud !== current.flat_monthly_aud ||
      pricing.per_scan_aud !== current.per_scan_aud
    )
  }).length

  return {
    current: {
      flat_monthly_aud: current.flat_monthly_aud,
      per_scan_aud: current.per_scan_aud,
      free_months: history[0]?.free_months ?? 0,
    },
    original: ORIGINAL_PRICING,
    history: history.map(({ id, flat_monthly_aud, per_scan_aud, free_months, created_at }) => ({
      id,
      flat_monthly_aud,
      per_scan_aud,
      free_months,
      created_at,
    })),
    subscribers: { total: subscriptions.length, on_other_price: onOtherPrice },
  }
}

/**
 * GET /api/admin/pricing
 * Current price and every past change.
 */
export async function GET() {
  if (!(await checkAdminApi())) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
  try {
    return NextResponse.json(await loadPricing())
  } catch (err) {
    console.error('[Pricing] Load failed:', err)
    return NextResponse.json({ error: 'Failed to load prices' }, { status: 500 })
  }
}

/**
 * POST /api/admin/pricing
 * Set the price for new customers and the free months. Saving free months also
 * gives them to existing accounts, through a database trigger. Stripe first, then the database, so the
 * price on screen can never be one that Stripe does not have.
 */
export async function POST(request: NextRequest) {
  const adminId = await checkAdminApi()
  if (!adminId) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const parsed = priceChangeSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 })
  }
  const { request_id, free_months, ...pricing } = parsed.data

  try {
    const [latest] = await getPriceHistory(1)
    const current = latest ?? { ...ORIGINAL_PRICING, free_months: 0 }
    const samePrice =
      current.flat_monthly_aud === pricing.flat_monthly_aud &&
      current.per_scan_aud === pricing.per_scan_aud
    if (samePrice && current.free_months === free_months) {
      return NextResponse.json(await loadPricing())
    }

    // Free months alone need nothing new in Stripe
    const stripePrices = samePrice
      ? {
          stripe_flat_price_id: latest?.stripe_flat_price_id ?? null,
          stripe_scan_price_id: latest?.stripe_scan_price_id ?? null,
        }
      : await createStripePrices(pricing, request_id)
    const { error } = await createServerClient()
      .from('price_changes')
      .insert({ id: request_id, ...pricing, free_months, ...stripePrices, changed_by: adminId })
    // 23505: this exact save already went through
    if (error && error.code !== '23505') throw new Error(error.message)

    return NextResponse.json(await loadPricing())
  } catch (err) {
    console.error('[Pricing] Save failed:', err)
    return NextResponse.json(
      {
        error: `Price not changed. ${explainStripeError(err) ?? 'Stripe or the database did not accept it. Please try again.'}`,
      },
      { status: 502 }
    )
  }
}
