import type Stripe from 'stripe'
import { getStripe } from './client'
import { createServerClient } from '@/lib/supabase/server'
import { getPlanPricing } from '@/lib/billing/pricing'

const MAX_RETRIES = 5

/** Subscription states that still hold a live Stripe subscription */
const LIVE_STATUSES: Stripe.Subscription.Status[] = ['active', 'trialing', 'past_due', 'unpaid', 'paused']

/**
 * Create or retrieve a Stripe customer for a user.
 * Idempotent: checks stripe_customer_id first.
 */
export async function createOrGetStripeCustomer(userId: string, email: string): Promise<string> {
  const supabase = createServerClient()

  const { data: user } = await supabase
    .from('users')
    .select('stripe_customer_id')
    .eq('id', userId)
    .single()

  if (user?.stripe_customer_id) return user.stripe_customer_id

  // Idempotency key: two quick clicks must not make two customers
  const customer = await getStripe().customers.create(
    { email, metadata: { supabase_user_id: userId, app: 'elendil' } },
    { idempotencyKey: `customer_${userId}` }
  )

  const { error } = await supabase
    .from('users')
    .update({ stripe_customer_id: customer.id })
    .eq('id', userId)
  if (error) throw new Error(`Failed to save Stripe customer: ${error.message}`)

  return customer.id
}

/** Checkout line items for the price on offer today. */
export function getCheckoutLineItems(): Stripe.Checkout.SessionCreateParams.LineItem[] {
  if (getPlanPricing()) {
    return [
      { price: process.env.STRIPE_PLAN_PRICE_ID!.trim(), quantity: 1 },
      // Metered, so no quantity. Its first tier must be free up to the included scans.
      { price: process.env.STRIPE_OVERAGE_PRICE_ID!.trim() },
    ]
  }
  const priceId = process.env.STRIPE_PRICE_ID?.trim()
  if (!priceId) throw new Error('Missing STRIPE_PRICE_ID environment variable')
  return [{ price: priceId }]
}

/** True when the customer already has a subscription that is not finished. */
export async function hasLiveSubscription(customerId: string): Promise<boolean> {
  const { data } = await getStripe().subscriptions.list({
    customer: customerId,
    status: 'all',
    limit: 20,
  })
  return data.some((sub) => LIVE_STATUSES.includes(sub.status))
}

/** Cancel every live subscription, used when an account is deleted. */
export async function cancelAllSubscriptions(customerId: string): Promise<void> {
  const stripe = getStripe()
  const { data } = await stripe.subscriptions.list({
    customer: customerId,
    status: 'all',
    limit: 100,
  })
  for (const sub of data) {
    if (LIVE_STATUSES.includes(sub.status)) await stripe.subscriptions.cancel(sub.id)
  }
}

/** Map a Stripe subscription to a billing_subscriptions row. */
export function toSubscriptionRow(subscription: Stripe.Subscription, userId: string) {
  const iso = (seconds: number | null) => (seconds ? new Date(seconds * 1000).toISOString() : null)
  const items = subscription.items.data
  const planItem = items.find((item) => item.price.id === process.env.STRIPE_PLAN_PRICE_ID?.trim())

  return {
    user_id: userId,
    stripe_subscription_id: subscription.id,
    // Plan subscriptions hold two prices; the plan price decides how usage is priced
    stripe_price_id: (planItem ?? items[0])?.price.id ?? null,
    status: subscription.status,
    current_period_start: iso(subscription.current_period_start),
    current_period_end: iso(subscription.current_period_end),
    cancel_at_period_end: subscription.cancel_at_period_end,
    canceled_at: iso(subscription.canceled_at),
    ended_at: iso(subscription.ended_at),
    updated_at: new Date().toISOString(),
  }
}

export interface UsageEvent {
  id: string
  idempotency_key: string
  stripe_customer_id: string
  retry_count: number
  created_at: string
}

export const USAGE_EVENT_COLUMNS =
  'id, idempotency_key, stripe_customer_id, retry_count, created_at'

/**
 * Send one queued usage event to Stripe and save the result.
 * Safe to repeat: Stripe drops duplicates by identifier.
 */
export async function sendUsageEvent(
  event: UsageEvent
): Promise<'sent' | 'failed' | 'dead_letter'> {
  const supabase = createServerClient()

  try {
    await getStripe().billing.meterEvents.create({
      event_name: process.env.STRIPE_METER_EVENT_NAME?.trim() || 'qr_scan',
      payload: { value: '1', stripe_customer_id: event.stripe_customer_id },
      identifier: event.idempotency_key,
      timestamp: Math.floor(new Date(event.created_at).getTime() / 1000),
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    const retryCount = event.retry_count + 1
    const status = retryCount >= MAX_RETRIES ? 'dead_letter' : 'failed'
    console.error(`[Billing] Meter event ${status}: ${event.idempotency_key}`, message)
    await supabase
      .from('scan_usage_events')
      .update({ status, retry_count: retryCount, last_error: message })
      .eq('id', event.id)
    return status
  }

  await supabase
    .from('scan_usage_events')
    .update({ status: 'sent', sent_at: new Date().toISOString() })
    .eq('id', event.id)
  return 'sent'
}

/** Retry queued events, oldest first. Optionally only for one user. */
export async function retryUsageEvents(limit: number, userId?: string) {
  let query = createServerClient()
    .from('scan_usage_events')
    .select(USAGE_EVENT_COLUMNS)
    .in('status', ['pending', 'failed'])
    .lt('retry_count', MAX_RETRIES)
    // Leave brand-new rows to the request that made them
    .lt('created_at', new Date(Date.now() - 60_000).toISOString())
    .order('created_at', { ascending: true })
    .limit(limit)
  if (userId) query = query.eq('user_id', userId)

  const { data, error } = await query
  if (error) throw new Error(error.message)

  const result = { processed: data.length, sent: 0, failed: 0, dead_letter: 0 }
  for (const event of data as UsageEvent[]) result[await sendUsageEvent(event)]++
  return result
}
