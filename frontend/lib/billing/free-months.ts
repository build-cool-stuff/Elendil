/**
 * Free months. Shared by server, Edge and browser.
 *
 * The database gives them once per account: to existing accounts when the admin
 * turns the offer on, and to new ones when they are made (migration 017). No
 * card is needed. While they run, nothing is charged and all features are on. If the
 * customer adds a card early, Stripe holds the first charge until they end.
 */

import { calculateScanSpend, roundCents, type Pricing } from './pricing'

export const MAX_FREE_MONTHS = 12

/** Stripe rejects a first charge less than 48 hours away, so leave some room */
const MIN_TRIAL_MS = 49 * 60 * 60 * 1000

interface FreeFields {
  /** users.free_until */
  free_until?: string | null
  /** billing_subscriptions of the live subscription, if there is one */
  subscription?: { status: string; trial_end?: string | null } | null
}

/** When free time ends, or null if this account is not in free time now */
export function getFreeUntil({ free_until, subscription }: FreeFields, now = Date.now()): string | null {
  const trialEnd = subscription?.status === 'trialing' ? subscription.trial_end : null
  const ends = [free_until, trialEnd]
    .filter((iso): iso is string => !!iso && new Date(iso).getTime() > now)
    .sort((a, b) => new Date(b).getTime() - new Date(a).getTime())
  return ends[0] ?? null
}

/**
 * When Stripe should first charge someone who subscribes now (Unix seconds).
 * Undefined means now. Only the account's own free months count, so cancelling
 * and subscribing again cannot stretch them.
 */
export function getFirstChargeTime(freeUntil: string | null | undefined, now = Date.now()): number | undefined {
  if (!freeUntil) return undefined
  const end = new Date(freeUntil).getTime()
  if (end <= now) return undefined
  return Math.ceil(Math.max(end, now + MIN_TRIAL_MS) / 1000)
}

export interface Waived {
  months: number
  scans: number
  flat_aud: number
  scan_aud: number
  total_aud: number
}

/** What the customer would have paid so far. A month counts once it starts. */
export function calculateWaived(
  pricing: Pricing,
  { startedAt, freeMonths, scans }: { startedAt: string; freeMonths: number; scans: number },
  now = new Date()
): Waived {
  const start = new Date(startedAt)
  let months = 1
  while (months < freeMonths && addMonths(start, months) <= now) months++

  const flat_aud = roundCents(pricing.flat_monthly_aud * months)
  const scan_aud = calculateScanSpend(pricing, scans)
  return { months, scans, flat_aud, scan_aud, total_aud: roundCents(flat_aud + scan_aud) }
}

/** Same day n months on, or the last day of a shorter month, like Postgres */
function addMonths(date: Date, n: number): Date {
  const next = new Date(date)
  next.setUTCMonth(next.getUTCMonth() + n)
  if (next.getUTCDate() !== date.getUTCDate()) next.setUTCDate(0)
  return next
}

/** "1 month free" or "3 months free" */
export const describeFreeMonths = (n: number) => `${n} month${n === 1 ? '' : 's'} free`
