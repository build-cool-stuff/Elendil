/**
 * Price maths and wording, shared by server, Edge and browser (no SDK imports).
 *
 * A price has two parts: a flat amount each month and an amount for each scan.
 * The admin sets both at /admin/pricing. See lib/stripe/pricing.ts.
 */

export interface Pricing {
  flat_monthly_aud: number
  per_scan_aud: number
}

/** The price before the first change in /admin/pricing (STRIPE_PRICE_ID) */
export const ORIGINAL_PRICING: Pricing = { flat_monthly_aud: 0, per_scan_aud: 20 }

/** Price an existing subscription pays. Customers keep the price they signed up for. */
export function getSubscriptionPricing(
  row: { flat_monthly_aud?: number | null; per_scan_aud?: number | null } | null | undefined
): Pricing {
  if (row?.flat_monthly_aud == null || row.per_scan_aud == null) return ORIGINAL_PRICING
  return { flat_monthly_aud: Number(row.flat_monthly_aud), per_scan_aud: Number(row.per_scan_aud) }
}

export const roundCents = (amount: number) => Math.round(amount * 100) / 100

/** Cost of the scans alone. This is what the spend limit applies to. */
export function calculateScanSpend(pricing: Pricing, scans: number): number {
  return roundCents(scans * pricing.per_scan_aud)
}

/** Total cost for one month */
export function calculateSpend(pricing: Pricing, scans: number): number {
  return roundCents(pricing.flat_monthly_aud + scans * pricing.per_scan_aud)
}

/** $20 or $20.50 */
export function formatAud(amount: number): string {
  return new Intl.NumberFormat('en-AU', {
    style: 'currency',
    currency: 'AUD',
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
  }).format(amount)
}

/** "$99 a month plus $0.50 per scan" */
export function describePricing({ flat_monthly_aud, per_scan_aud }: Pricing): string {
  const flat = `${formatAud(flat_monthly_aud)} a month`
  const scan = `${formatAud(per_scan_aud)} per scan`
  if (!per_scan_aud) return flat
  return flat_monthly_aud ? `${flat} plus ${scan}` : scan
}
