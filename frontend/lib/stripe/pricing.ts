import Stripe from 'stripe'
import { getStripe } from './client'
import { createServerClient } from '@/lib/supabase/server'
import { getFreeUntil } from '@/lib/billing/free-months'
import { ORIGINAL_PRICING, type Pricing } from '@/lib/billing/pricing'

export interface PriceChange extends Pricing {
  id: string
  /** Free months for accounts made while this is the newest row */
  free_months: number
  stripe_flat_price_id: string | null
  /** Null with a scan price above zero means the original price, STRIPE_PRICE_ID */
  stripe_scan_price_id: string | null
  created_at: string
}

const FLAT_PRODUCT_ID = 'elendil_monthly'
const COLUMNS =
  'id, flat_monthly_aud, per_scan_aud, free_months, stripe_flat_price_id, stripe_scan_price_id, created_at'

/** Every price change, newest first. Empty until the first change. */
export async function getPriceHistory(limit = 100): Promise<PriceChange[]> {
  const { data, error } = await createServerClient()
    .from('price_changes')
    .select(COLUMNS)
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw new Error(`Failed to load prices: ${error.message}`)
  return data
}

interface FreeMonthsUser {
  free_until: string | null
  signup_price_id: string | null
}

/**
 * The price row someone gets if they subscribe now. During the free months it
 * is the price they were shown when they joined, even if it has changed since.
 */
async function getOfferFor(user: FreeMonthsUser): Promise<PriceChange | null> {
  if (user.signup_price_id && getFreeUntil(user)) {
    const { data, error } = await createServerClient()
      .from('price_changes')
      .select(COLUMNS)
      .eq('id', user.signup_price_id)
      .single()
    if (error) throw new Error(`Failed to load signup price: ${error.message}`)
    return data
  }
  return (await getPriceHistory(1))[0] ?? null
}

/** The price someone gets if they subscribe now */
export async function getOfferedPricing(user: FreeMonthsUser): Promise<Pricing> {
  const current = await getOfferFor(user)
  return current
    ? { flat_monthly_aud: current.flat_monthly_aud, per_scan_aud: current.per_scan_aud }
    : ORIGINAL_PRICING
}

/** Checkout lines for the price someone gets if they subscribe now */
export async function getCheckoutLineItems(
  user: FreeMonthsUser
): Promise<Stripe.Checkout.SessionCreateParams.LineItem[]> {
  const current = await getOfferFor(user)
  if (!current) return [{ price: getOriginalPriceId() }]

  const items: Stripe.Checkout.SessionCreateParams.LineItem[] = []
  if (current.stripe_flat_price_id) items.push({ price: current.stripe_flat_price_id, quantity: 1 })
  // Metered, so no quantity
  if (current.per_scan_aud > 0) items.push({ price: current.stripe_scan_price_id ?? getOriginalPriceId() })
  return items
}

function getOriginalPriceId(): string {
  const priceId = process.env.STRIPE_PRICE_ID?.trim()
  if (!priceId) throw new Error('Missing STRIPE_PRICE_ID environment variable')
  return priceId
}

/**
 * Make the Stripe prices for a new price. Stripe prices cannot be edited, so
 * every change makes new ones and old customers stay on theirs.
 * Safe to repeat with the same requestId.
 */
export async function createStripePrices(
  pricing: Pricing,
  requestId: string,
  stripe: Stripe = getStripe()
): Promise<{ stripe_flat_price_id: string | null; stripe_scan_price_id: string | null }> {
  const cents = (aud: number) => Math.round(aud * 100)
  let flatId: string | null = null
  let scanId: string | null = null

  if (pricing.per_scan_aud > 0) {
    // Scans are counted by the meter behind the original price, so reuse it
    const original = await stripe.prices.retrieve(getOriginalPriceId())
    const meter = original.recurring?.meter
    if (!meter) throw new Error('STRIPE_PRICE_ID is not a metered price')
    const product = typeof original.product === 'string' ? original.product : original.product.id
    const price = await stripe.prices.create(
      {
        product,
        currency: 'aud',
        unit_amount: cents(pricing.per_scan_aud),
        recurring: { interval: 'month', usage_type: 'metered', meter },
      },
      { idempotencyKey: `price_scan_${requestId}` }
    )
    scanId = price.id
  }

  if (pricing.flat_monthly_aud > 0) {
    const price = await stripe.prices.create(
      {
        product: await ensureFlatProduct(stripe),
        currency: 'aud',
        unit_amount: cents(pricing.flat_monthly_aud),
        recurring: { interval: 'month' },
      },
      { idempotencyKey: `price_flat_${requestId}` }
    )
    flatId = price.id
  }

  return { stripe_flat_price_id: flatId, stripe_scan_price_id: scanId }
}

/** Plain words for the Stripe setup problems the admin can fix */
export function explainStripeError(err: unknown): string | null {
  if (err instanceof Stripe.errors.StripeAuthenticationError) {
    return err.code === 'api_key_expired'
      ? 'Your Stripe key has expired. Make a new one in Stripe, save it as STRIPE_SECRET_KEY in Vercel, then redeploy.'
      : 'Stripe did not accept your key. Check STRIPE_SECRET_KEY in Vercel, then redeploy.'
  }
  if (err instanceof Stripe.errors.StripePermissionError) {
    return 'Your Stripe key is not allowed to make prices. Give it write access to Products and Prices.'
  }
  if (err instanceof Stripe.errors.StripeInvalidRequestError && err.code === 'resource_missing') {
    return 'Stripe cannot find your original price. Check that STRIPE_PRICE_ID in Vercel belongs to the same Stripe account and mode as your key.'
  }
  return null
}

async function ensureFlatProduct(stripe: Stripe): Promise<string> {
  try {
    await stripe.products.create({ id: FLAT_PRODUCT_ID, name: 'Elendil monthly plan' })
  } catch (err) {
    if ((err as { code?: string }).code !== 'resource_already_exists') throw err
  }
  return FLAT_PRODUCT_ID
}

/** Read what a subscription pays from its Stripe items. Nulls mean the original price. */
export function readSubscriptionPricing(items: Stripe.SubscriptionItem[]): {
  flat_monthly_aud: number | null
  per_scan_aud: number | null
} {
  let flat = 0
  let scan = 0
  for (const { price, quantity } of items) {
    if (price.unit_amount === null) return { flat_monthly_aud: null, per_scan_aud: null }
    if (price.recurring?.usage_type === 'metered') scan += price.unit_amount
    else flat += price.unit_amount * (quantity ?? 1)
  }
  return { flat_monthly_aud: flat / 100, per_scan_aud: scan / 100 }
}
