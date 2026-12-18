/**
 * Edge-compatible billing gate.
 *
 * Decides whether a campaign gets premium tracking (Meta Pixel, CAPI,
 * BigDataCloud precision geo) or a basic redirect with a basic scan record.
 *
 * Degraded when:
 * - billing is inactive and the 24h payment grace period is over, or
 * - the spend cap is on and this period's scan charges have reached it.
 *
 * New accounts in their free months always get premium, and are never charged.
 *
 * Fail-open: if usage cannot be counted, premium features stay on.
 */

import { createEdgeClient, type EdgeCampaignData } from '@/lib/edge/supabase-edge'
import type { ScanCharge } from '@/lib/edge/record-scan'
import { calculateScanSpend, getSubscriptionPricing } from '@/lib/billing/pricing'

export function isInGracePeriod(campaign: Pick<EdgeCampaignData, 'grace_period_end'>): boolean {
  return !!campaign.grace_period_end && new Date(campaign.grace_period_end) > new Date()
}

/** What to do with a billable scan. Free time wins over everything else. */
export function getScanCharge(campaign: EdgeCampaignData): ScanCharge {
  if (campaign.free_until) return 'waive'
  return campaign.billing_active && !isInGracePeriod(campaign) ? 'bill' : 'none'
}

export async function isPremiumActive(campaign: EdgeCampaignData): Promise<boolean> {
  if (campaign.free_until) return true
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
    .neq('status', 'waived')
    .gte('created_at', periodStart)

  if (error) {
    console.error('[Billing] Failed to count usage:', error.message)
    return true
  }

  const spend = calculateScanSpend(getSubscriptionPricing(campaign), count ?? 0)
  return spend < campaign.spend_cap_amount_aud
}
