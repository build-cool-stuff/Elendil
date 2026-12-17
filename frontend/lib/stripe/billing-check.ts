/**
 * Edge-compatible billing gate.
 *
 * Decides whether a campaign gets premium tracking (Meta Pixel, CAPI,
 * BigDataCloud precision geo) or a basic redirect with a basic scan record.
 *
 * Degraded when:
 * - billing is inactive and the 24h payment grace period is over, or
 * - the spend cap is on and this period's spend has reached it.
 *
 * Fail-open: if usage cannot be counted, premium features stay on.
 */

import { createEdgeClient, type EdgeCampaignData } from '@/lib/edge/supabase-edge'
import { calculateSpend, getSubscriptionPricing } from '@/lib/billing/pricing'

export function isInGracePeriod(campaign: Pick<EdgeCampaignData, 'grace_period_end'>): boolean {
  return !!campaign.grace_period_end && new Date(campaign.grace_period_end) > new Date()
}

export async function isPremiumActive(campaign: EdgeCampaignData): Promise<boolean> {
  if (isInGracePeriod(campaign)) return true
  if (!campaign.billing_active) return false
  if (!campaign.spend_cap_enabled) return true

  const now = new Date()
  const periodStart =
    campaign.period_start ??
    new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString()

  // Usage events are exactly what gets billed, unlike raw scans
  const { count, error } = await createEdgeClient()
    .from('scan_usage_events')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', campaign.user_id)
    .gte('created_at', periodStart)

  if (error) {
    console.error('[Billing] Failed to count usage:', error.message)
    return true
  }

  const spend = calculateSpend(getSubscriptionPricing(campaign.stripe_price_id), count ?? 0)
  return spend < campaign.spend_cap_amount_aud
}
