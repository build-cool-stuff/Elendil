"use client"

import { useEffect, useRef, useState } from "react"
import { Button, Card } from "shared-components"
import type { BillingStatus } from "@/hooks/use-billing-status"
import { useBillingStatus } from "@/hooks/use-billing-status"
import { describeFreeMonths } from "@/lib/billing/free-months"
import { calculateScanSpend, describePricing, formatAud, roundCents } from "@/lib/billing/pricing"

type FreeBilling = BillingStatus & { free: NonNullable<BillingStatus["free"]> }

const DAY_MS = 86400000
const EXAMPLE_SCANS = 100

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric" })

const isFree = (billing: BillingStatus | null): billing is FreeBilling => !!billing?.free

/** Shown once, the first time a new account with free months opens the dashboard */
export function FreeMonthsNotice() {
  const { billing, mutate } = useBillingStatus()
  const ref = useRef<HTMLDialogElement>(null)
  const [isClosed, setIsClosed] = useState(false)
  const show = isFree(billing) && !billing.free.notice_seen && !isClosed

  useEffect(() => {
    if (show && !ref.current?.open) ref.current?.showModal()
  }, [show])

  if (!show) return null
  const { free } = billing

  // Runs for the button, the Esc key and the phone back gesture
  const onClose = async () => {
    setIsClosed(true)
    // If this fails, the message shows again next visit
    const res = await fetch("/api/billing/free-notice", { method: "POST" }).catch(() => null)
    if (res?.ok) mutate()
  }

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="free-title"
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-2xl border border-[var(--app-line)] bg-[var(--app-card)] p-5 text-white backdrop:bg-black/70 sm:p-7"
    >
      <div className="space-y-6">
        <div>
          <h2 id="free-title" className="text-2xl font-semibold text-balance">
            Your {describeFreeMonths(free.months)} {free.months === 1 ? "is" : "are"} free
          </h2>
          <p className="mt-2 text-white/85">
            All fees and charges are waived until {formatDate(free.ends_at)}. Every feature is on.
          </p>
        </div>
        <FreeMonthsSummary billing={billing} />
        <Button variant="glass-solid" size="xl" className="w-full" onClick={() => ref.current?.close()} autoFocus>
          Got it
        </Button>
      </div>
    </dialog>
  )
}

/** Same numbers, always on the Billing page while the free months run */
export function FreeMonthsCard({ billing }: { billing: BillingStatus }) {
  if (!isFree(billing)) return null
  return (
    <Card variant="glass" className="gap-5 p-4 md:p-6">
      <h2 className="text-lg font-semibold">Free until {formatDate(billing.free.ends_at)}</h2>
      <FreeMonthsSummary billing={billing} />
    </Card>
  )
}

function FreeMonthsSummary({ billing }: { billing: FreeBilling }) {
  const { free, pricing, subscription } = billing
  const { waived } = free
  const hasFlat = pricing.flat_monthly_aud > 0
  const hasScans = pricing.per_scan_aud > 0
  const next = estimateMonth(billing)

  return (
    <>
      <div>
        <p className="text-white/75">You have saved so far</p>
        <p className="text-4xl font-semibold tabular-nums text-emerald-300">{formatAud(waived.total_aud)}</p>
        <dl className="mt-3 divide-y divide-white/10 border-y border-white/10">
          {hasFlat && (
            <Row
              label={waived.months === 1 ? "Monthly plan" : `Monthly plan, ${waived.months} months`}
              value={formatAud(waived.flat_aud)}
            />
          )}
          {hasScans && (
            <Row
              label={`${waived.scans.toLocaleString()} scan${waived.scans === 1 ? "" : "s"} at ${formatAud(pricing.per_scan_aud)} each`}
              value={formatAud(waived.scan_aud)}
            />
          )}
        </dl>
        {hasScans && <p className="mt-2 text-sm text-white/75">This goes up with each new person who scans.</p>}
      </div>

      <div>
        <h3 className="font-semibold">From {formatDate(free.ends_at)}</h3>
        <p className="mt-1 text-white/85">
          {describePricing(pricing)}, in AUD.
          {hasScans &&
            (next.isExample
              ? ` For example, ${next.scans} scans in a month would cost ${formatAud(next.total)}.`
              : ` At your pace of about ${next.scans.toLocaleString()} scans a month, expect about ${formatAud(Math.round(next.total))}.`)}
        </p>
        <p className="mt-2 text-white/85">{whatHappensNext(subscription)}</p>
      </div>
    </>
  )
}

function whatHappensNext(subscription: BillingStatus["subscription"]): string {
  if (!subscription) {
    return "You will not be charged unless you add a card. Without one, ad tracking and suburb data pause on that day. Your QR codes keep working."
  }
  return subscription.cancel_at_period_end
    ? "Your subscription is set to end, so you will not be charged."
    : "Your card is saved. The first charge is on that day."
}

/** A normal month at the current scan rate, or an example when it is too early to tell */
function estimateMonth({ free, pricing, usage }: FreeBilling) {
  const days = (Date.now() - new Date(free.started_at).getTime()) / DAY_MS
  const isExample = days < 7 || free.waived.scans === 0
  const scans = isExample ? EXAMPLE_SCANS : Math.round((free.waived.scans / days) * 30)
  let scanSpend = calculateScanSpend(pricing, scans)
  if (!isExample && usage.spend_cap_enabled) scanSpend = Math.min(scanSpend, usage.spend_cap_aud)
  return { isExample, scans, total: roundCents(pricing.flat_monthly_aud + scanSpend) }
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <dt className="text-white/80">{label}</dt>
      <dd className="font-medium tabular-nums">{value}</dd>
    </div>
  )
}
