/**
 * Single source of truth for prices.
 *
 * Two models:
 * - per_scan: legacy, $20 AUD for each unique scan.
 * - plan: flat monthly fee with scans included, then a small overage fee.
 *
 * New checkouts use the plan only when STRIPE_PLAN_PRICE_ID,
 * STRIPE_OVERAGE_PRICE_ID and all three BILLING_PLAN_* numbers are set.
 * Until then the app keeps showing and charging the legacy price, so the
 * price on screen always matches the price in Stripe.
 *
 * Works in both Edge and Node (no SDK imports).
 */

export type Pricing =
  | { model: 'per_scan'; per_scan_aud: number }
  | { model: 'plan'; monthly_aud: number; included_scans: number; overage_aud: number }

export const LEGACY_PRICING: Pricing = { model: 'per_scan', per_scan_aud: 20 }

function readNumber(value: string | undefined): number | null {
  if (!value?.trim()) return null
  const n = Number(value)
  return Number.isFinite(n) && n >= 0 ? n : null
}

/** The flat plan, or null when it is not fully configured. */
export function getPlanPricing(): Pricing | null {
  const monthly = readNumber(process.env.BILLING_PLAN_MONTHLY_AUD)
  const included = readNumber(process.env.BILLING_PLAN_INCLUDED_SCANS)
  const overage = readNumber(process.env.BILLING_PLAN_OVERAGE_AUD)
  if (
    !process.env.STRIPE_PLAN_PRICE_ID ||
    !process.env.STRIPE_OVERAGE_PRICE_ID ||
    monthly === null ||
    included === null ||
    overage === null
  ) {
    return null
  }
  return { model: 'plan', monthly_aud: monthly, included_scans: included, overage_aud: overage }
}

/** Price offered to someone who subscribes today. */
export function getOfferedPricing(): Pricing {
  return getPlanPricing() ?? LEGACY_PRICING
}

/** Price for an existing subscription, based on the Stripe price it holds. */
export function getSubscriptionPricing(stripePriceId: string | null | undefined): Pricing {
  if (!stripePriceId) return getOfferedPricing()
  const plan = getPlanPricing()
  return plan && stripePriceId === process.env.STRIPE_PLAN_PRICE_ID?.trim() ? plan : LEGACY_PRICING
}

/** Total cost in AUD for a number of billable scans in one period. */
export function calculateSpend(pricing: Pricing, scans: number): number {
  if (pricing.model === 'per_scan') return scans * pricing.per_scan_aud
  const extra = Math.max(0, scans - pricing.included_scans)
  return Math.round((pricing.monthly_aud + extra * pricing.overage_aud) * 100) / 100
}
