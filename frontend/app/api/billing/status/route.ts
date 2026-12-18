import { NextResponse, after } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { createServerClient } from '@/lib/supabase/server'
import { ensureUserExists } from '@/lib/supabase/ensure-user'
import { getStripe } from '@/lib/stripe/client'
import { retryUsageEvents, toSubscriptionRow } from '@/lib/stripe/billing'
import { calculateWaived, getFreeUntil } from '@/lib/billing/free-months'
import { calculateScanSpend, calculateSpend, getSubscriptionPricing } from '@/lib/billing/pricing'
import { getOfferedPricing } from '@/lib/stripe/pricing'

export const maxDuration = 30

/**
 * GET /api/billing/status
 * Returns billing status, usage count, accrued spend, and next invoice preview.
 * Spend cap values are now per-user (spend_cap_enabled + spend_cap_amount_aud).
 */
export async function GET() {
  const { userId: clerkId } = await auth()
  if (!clerkId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // First visit can land here before the Clerk webhook has made the row
  await ensureUserExists()

  const supabase = createServerClient()

  // Get user with billing info — includes spend cap settings
  const { data: user, error: userError } = await supabase
    .from('users')
    .select('id, stripe_customer_id, billing_active, grace_period_end, degraded_since, spend_cap_enabled, spend_cap_amount_aud, created_at, free_months, free_from, free_until, free_notice_seen_at, signup_price_id')
    .eq('clerk_id', clerkId)
    .single()

  if (userError || !user) {
    return NextResponse.json({ error: 'User not found' }, { status: 404 })
  }

  // Inline grace enforcement — if grace expired but not yet degraded, degrade now.
  // Compensates for Vercel's 24h cron limit by enforcing on every billing status poll.
  if (
    user.grace_period_end &&
    new Date(user.grace_period_end) <= new Date() &&
    !user.degraded_since
  ) {
    await supabase
      .from('users')
      .update({
        degraded_since: new Date().toISOString(),
        billing_active: false,
        grace_period_end: null,
      })
      .eq('id', user.id)

    user.billing_active = false
    user.degraded_since = new Date().toISOString()
    user.grace_period_end = null
  }

  // Per-user spend cap settings (defaults match migration 011)
  const spendCapEnabled = user.spend_cap_enabled ?? true
  const spendCapAud = Number(user.spend_cap_amount_aud ?? 5000)

  // Get active subscription from DB
  let { data: subscription } = await supabase
    .from('billing_subscriptions')
    .select('*')
    .eq('user_id', user.id)
    .in('status', ['active', 'past_due', 'trialing'])
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  // Self-healing: if customer exists in Stripe but no subscription in DB,
  // check Stripe directly and sync (handles webhook delivery failures)
  if (!subscription && user.stripe_customer_id) {
    try {
      const stripe = getStripe()
      const stripeSubs = await stripe.subscriptions.list({
        customer: user.stripe_customer_id,
        limit: 10,
      })
      // Trialing is someone who added a card during their free months
      const stripeSub = stripeSubs.data.find((s) => ['active', 'trialing'].includes(s.status))

      if (stripeSub) {
        const isActive = ['active', 'trialing'].includes(stripeSub.status)

        // Sync subscription to DB
        const subRecord = toSubscriptionRow(stripeSub, user.id)

        await supabase
          .from('billing_subscriptions')
          .upsert(subRecord, { onConflict: 'stripe_subscription_id' })

        // Update billing_active on user and clear degradation state
        if (isActive && !user.billing_active) {
          await supabase
            .from('users')
            .update({
              billing_active: true,
              degraded_since: null,
              grace_period_end: null,
            })
            .eq('id', user.id)
          user.billing_active = true
          user.degraded_since = null
          user.grace_period_end = null
        }

        // Use the synced subscription for the response
        subscription = {
          ...subRecord,
          id: stripeSub.id,
          created_at: new Date().toISOString(),
        } as typeof subscription

        console.log(`[Billing] Self-healed: synced subscription ${stripeSub.id} for user ${user.id}`)
      }
    } catch (err) {
      console.error('[Billing] Self-heal Stripe check failed:', err)
    }
  }

  const freeUntil = getFreeUntil({ free_until: user.free_until, subscription })

  // Free months ended and no card was added. Nothing runs at that moment, so
  // work it out here.
  if (!freeUntil && user.free_until && !user.billing_active && !user.grace_period_end) {
    user.degraded_since ??= user.free_until
  }

  // Count usage in current period
  const periodStart = subscription?.current_period_start
    || new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString()

  // Get user's campaign IDs for scan counting
  const { data: userCampaigns } = await supabase
    .from('campaigns')
    .select('id')
    .eq('user_id', user.id)

  const campaignIds = (userCampaigns || []).map((c) => c.id)

  // Usage events are exactly what Stripe bills. Scans while degraded, repeat
  // scans and VPN scans never create one.
  const { count: usageCount } = await supabase
    .from('scan_usage_events')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', user.id)
    .neq('status', 'waived')
    .gte('created_at', periodStart)

  const currentScanCount = usageCount || 0
  const pricing = subscription
    ? getSubscriptionPricing(subscription)
    : await getOfferedPricing(user)
  // The limit covers scan charges only. The flat price is fixed, so it cannot run over.
  const isCharged = !!subscription && !freeUntil
  const scanSpendAud = isCharged ? calculateScanSpend(pricing, currentScanCount) : 0
  const accruedSpendAud = isCharged ? calculateSpend(pricing, currentScanCount) : 0

  let free = null
  if (freeUntil) {
    const { count: waivedScans } = await supabase
      .from('scan_usage_events')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('status', 'waived')
    free = {
      months: user.free_months,
      started_at: user.free_from,
      ends_at: freeUntil,
      notice_seen: !!user.free_notice_seen_at,
      waived: calculateWaived(pricing, {
        startedAt: user.free_from,
        freeMonths: user.free_months,
        scans: waivedScans ?? 0,
      }),
    }
  }

  // Get upcoming invoice preview if customer exists
  let upcomingInvoice = null
  if (user.stripe_customer_id) {
    try {
      const stripe = getStripe()
      const invoice = await stripe.invoices.retrieveUpcoming({
        customer: user.stripe_customer_id,
      })
      upcomingInvoice = {
        amount_due: invoice.amount_due,
        currency: invoice.currency,
        period_end: invoice.period_end,
      }
    } catch {
      // No upcoming invoice (e.g., no active subscription)
    }
  }

  // Grace period status
  const inGrace = !!(user.grace_period_end && new Date(user.grace_period_end) > new Date())
  let graceHoursRemaining: number | null = null
  if (inGrace && user.grace_period_end) {
    graceHoursRemaining = Math.max(0,
      (new Date(user.grace_period_end).getTime() - Date.now()) / (1000 * 60 * 60)
    )
  }

  // Count missed leads (scans since degradation started)
  let missedLeadsCount = 0
  if (user.degraded_since && campaignIds.length > 0) {
    const { count: missedCount } = await supabase
      .from('scans')
      .select('*', { count: 'exact', head: true })
      .in('campaign_id', campaignIds)
      .gte('scanned_at', user.degraded_since)
      .eq('is_first_scan', true)

    missedLeadsCount = missedCount || 0
  }

  // Degraded if:
  // - billing inactive (and not in grace period), OR
  // - spend cap enabled AND scan charges >= user's cap amount
  // - never during free time
  const degraded =
    !freeUntil &&
    ((!user.billing_active && !inGrace) || (spendCapEnabled && scanSpendAud >= spendCapAud))

  // The daily cron is slow, so also retry this user's queued events here
  if (user.stripe_customer_id) {
    after(() =>
      retryUsageEvents(5, user.id).catch((err) =>
        console.error('[Billing] Inline retry failed:', err)
      )
    )
  }

  return NextResponse.json({
    billing_active: user.billing_active,
    has_stripe_customer: !!user.stripe_customer_id,
    degraded,
    subscription: subscription
      ? {
          id: subscription.stripe_subscription_id,
          status: subscription.status,
          current_period_start: subscription.current_period_start,
          current_period_end: subscription.current_period_end,
          cancel_at_period_end: subscription.cancel_at_period_end,
        }
      : null,
    usage: {
      scan_count: currentScanCount,
      accrued_spend_aud: accruedSpendAud,
      scan_spend_aud: scanSpendAud,
      spend_cap_aud: spendCapAud,
      spend_cap_enabled: spendCapEnabled,
    },
    pricing,
    free,
    upcoming_invoice: upcomingInvoice,
    grace_period: inGrace
      ? {
          active: true,
          ends_at: user.grace_period_end,
          hours_remaining: graceHoursRemaining,
        }
      : null,
    degraded_since: user.degraded_since,
    missed_leads_count: missedLeadsCount,
  })
}
