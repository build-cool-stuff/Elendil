"use client"

import { useState, type ReactNode } from "react"
import { Button, Card } from "shared-components"
import { AlertTriangle, Check, ExternalLink, Loader2 } from "lucide-react"
import { PageHeader } from "@/components/app-shell"
import { FreeMonthsCard } from "@/components/dashboard/free-months"
import { Switch } from "@/components/switch"
import { useBillingStatus, type BillingStatus } from "@/hooks/use-billing-status"
import { getFirstChargeTime } from "@/lib/billing/free-months"
import {
  calculateScanSpend,
  describePricing,
  formatAud,
} from "@/lib/billing/pricing"

const DAY_MS = 86400000

/** Stripe moves the first charge back a little when the free time is nearly over */
const firstCharge = (freeUntil: string) =>
  new Date((getFirstChargeTime(freeUntil) ?? Date.now() / 1000) * 1000).toISOString()

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" })

/** Opens a Stripe page: checkout ("setup") or the customer portal ("portal") */
function useStripeRedirect() {
  const [isOpening, setIsOpening] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const open = async (page: "setup" | "portal") => {
    setIsOpening(true)
    setError(null)
    try {
      const res = await fetch(`/api/billing/${page}`, { method: "POST" })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data.url) {
        window.location.href = data.url
        return
      }
      setError(data.error || "Could not open the payment page. Please try again.")
    } catch {
      setError("Could not open the payment page. Check your connection and try again.")
    }
    setIsOpening(false)
  }

  return { open, isOpening, error }
}

export function BillingPanel() {
  const { billing, isLoading, mutate } = useBillingStatus(15000)

  if (isLoading) {
    return (
      <div className="space-y-6" aria-label="Loading billing">
        <PageHeader title="Billing" />
        <Card variant="glass" className="h-64 animate-pulse" />
        <Card variant="glass" className="h-40 animate-pulse" />
      </div>
    )
  }

  if (!billing) {
    return (
      <div className="space-y-6">
        <PageHeader title="Billing" />
        <Card variant="glass" className="items-start p-6">
          <p>Could not load your billing details.</p>
          <Button variant="glass" onClick={() => mutate()}>Try again</Button>
        </Card>
      </div>
    )
  }

  // No customer yet, checkout not finished, or subscription ended
  if (!billing.has_stripe_customer || (!billing.billing_active && !billing.subscription)) {
    return <Setup billing={billing} />
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Billing" description={describePricing(billing.pricing)} />
      <Notices billing={billing} />
      {billing.free ? <FreeMonthsCard billing={billing} /> : <ThisMonth billing={billing} />}
      <ScanLimit
        key={`${billing.usage.spend_cap_enabled}-${billing.usage.spend_cap_aud}`}
        usage={billing.usage}
        onSaved={() => mutate()}
      />
      <Payment billing={billing} />
    </div>
  )
}

function Notice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div role="alert" className="flex gap-3 rounded-xl border border-amber-400/40 bg-amber-400/10 p-4">
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" aria-hidden />
      <div className="space-y-1">
        <p className="font-semibold text-amber-100">{title}</p>
        <div className="text-white/85">{children}</div>
      </div>
    </div>
  )
}

function Notices({ billing }: { billing: BillingStatus }) {
  const { grace_period: grace, usage } = billing
  const limitUsed = usage.spend_cap_enabled ? usage.scan_spend_aud / usage.spend_cap_aud : 0
  const missed =
    billing.degraded_since && billing.missed_leads_count > 0
      ? ` ${billing.missed_leads_count} scan${billing.missed_leads_count === 1 ? "" : "s"} since ${formatDate(billing.degraded_since)} had no ad tracking.`
      : ""

  if (grace?.active) {
    const hours = grace.hours_remaining
    return (
      <Notice title="Your last payment failed">
        Update your card {hours && hours > 1 ? `in the next ${Math.ceil(hours)} hours` : "now"} to keep ad
        tracking and suburb data on.
      </Notice>
    )
  }
  if (billing.degraded) {
    return (
      <Notice title="Ad tracking and suburb data are paused">
        {billing.billing_active
          ? `You reached your ${formatAud(usage.spend_cap_aud)} scan limit. Raise the limit below, or wait for the next billing month.`
          : "Your subscription is not active. Update your payment details below."}{" "}
        Your QR codes still work.{missed}
      </Notice>
    )
  }
  if (limitUsed >= 0.7) {
    return (
      <Notice title={`You have used ${Math.round(limitUsed * 100)}% of your scan limit`}>
        Ad tracking and suburb data pause at {formatAud(usage.spend_cap_aud)}. Your QR codes keep working.
      </Notice>
    )
  }
  return null
}

function ThisMonth({ billing }: { billing: BillingStatus }) {
  const { pricing, usage, subscription } = billing
  return (
    <Card variant="glass" className="gap-5 p-4 md:p-6">
      <div>
        <h2 className="text-white/75">This month so far</h2>
        <p className="text-4xl font-semibold tabular-nums">{formatAud(usage.accrued_spend_aud)}</p>
        {subscription && <p className="mt-1 text-white/75">{forecast(billing)}</p>}
      </div>
      <dl className="divide-y divide-white/10 border-t border-white/10">
        {pricing.flat_monthly_aud > 0 && (
          <Line label="Monthly plan" value={formatAud(pricing.flat_monthly_aud)} />
        )}
        <Line
          label={`${usage.scan_count.toLocaleString()} scans${pricing.per_scan_aud ? ` at ${formatAud(pricing.per_scan_aud)} each` : ""}`}
          value={pricing.per_scan_aud ? formatAud(usage.scan_spend_aud) : "Included"}
        />
      </dl>
      <p className="text-sm text-white/75">
        You pay once per person per code. Repeat scans, bots and VPN scans are free.
      </p>
    </Card>
  )
}

/** "About $173 by 2 Jan" at the current scan rate */
function forecast({ pricing, usage, subscription }: BillingStatus): string {
  const start = new Date(subscription!.current_period_start).getTime()
  const end = new Date(subscription!.current_period_end).getTime()
  const elapsed = Math.max(DAY_MS, Date.now() - start)
  const scans = Math.max(usage.scan_count, Math.round((usage.scan_count * (end - start)) / elapsed))
  let scanSpend = calculateScanSpend(pricing, scans)
  if (usage.spend_cap_enabled) {
    scanSpend = Math.max(usage.scan_spend_aud, Math.min(scanSpend, usage.spend_cap_aud))
  }
  const total = Math.round(pricing.flat_monthly_aud + scanSpend)
  return `About ${formatAud(total)} by ${formatDate(subscription!.current_period_end)} at this rate`
}

function Line({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <dt className="text-white/80">{label}</dt>
      <dd className="text-right font-medium tabular-nums">{value}</dd>
    </div>
  )
}

function ScanLimit({ usage, onSaved }: { usage: BillingStatus["usage"]; onSaved: () => void }) {
  const [amount, setAmount] = useState(String(usage.spend_cap_aud))
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const enabled = usage.spend_cap_enabled
  const percent = Math.min(100, (usage.scan_spend_aud / usage.spend_cap_aud) * 100)

  const save = async (change: { spend_cap_enabled?: boolean; spend_cap_amount_aud?: number }) => {
    setIsSaving(true)
    setError(null)
    try {
      const res = await fetch("/api/billing/spend-cap", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(change),
      })
      if (res.ok) onSaved()
      else setError("Limit not saved. Please try again.")
    } catch {
      setError("Limit not saved. Check your connection and try again.")
    } finally {
      setIsSaving(false)
    }
  }

  const saveAmount = () => {
    const value = Number(amount)
    if (!(value >= 100 && value <= 1000000)) {
      setError("Enter an amount from $100 to $1,000,000")
      return
    }
    save({ spend_cap_amount_aud: value })
  }

  return (
    <Card variant="glass" className="gap-5 p-4 md:p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">Monthly scan limit</h2>
          <p className="mt-1 text-white/75">
            {enabled
              ? "Stops scan charges at this amount. Your QR codes keep working, but ad tracking and suburb data pause."
              : "Off. Scan charges have no limit."}
          </p>
        </div>
        <Switch
          label="Monthly scan limit"
          checked={enabled}
          onChange={(spend_cap_enabled) => save({ spend_cap_enabled })}
          disabled={isSaving}
        />
      </div>

      {enabled && (
        <>
          <div>
            <div className="h-2 overflow-hidden rounded-full bg-white/10">
              <div
                className={`h-full rounded-full ${percent >= 70 ? "bg-amber-400" : "bg-blue-500"}`}
                style={{ width: `${percent}%` }}
              />
            </div>
            <p className="mt-2 text-sm text-white/75">
              {formatAud(usage.scan_spend_aud)} of {formatAud(usage.spend_cap_aud)} used
            </p>
          </div>
          <form
            className="max-w-sm"
            onSubmit={(e) => {
              e.preventDefault()
              saveAmount()
            }}
          >
            <label htmlFor="cap-amount" className="mb-2 block text-sm font-medium">
              Limit (AUD per month)
            </label>
            <div className="flex gap-3">
              <input
                id="cap-amount"
                inputMode="numeric"
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
                className="h-11 min-w-0 flex-1 rounded-xl border border-white/25 bg-black/25 px-4 tabular-nums text-white"
              />
              <Button type="submit" variant="glass" className="h-11 px-5" disabled={isSaving || Number(amount) === usage.spend_cap_aud}>
                {isSaving ? "Saving..." : "Save"}
              </Button>
            </div>
          </form>
        </>
      )}
      {error && <p role="alert" className="text-red-300">{error}</p>}
    </Card>
  )
}

function Payment({ billing }: { billing: BillingStatus }) {
  const { open, isOpening, error } = useStripeRedirect()
  const { subscription, upcoming_invoice: invoice } = billing
  return (
    <Card variant="glass" className="gap-4 p-4 md:p-6">
      <h2 className="text-lg font-semibold">Payment</h2>
      <dl className="divide-y divide-white/10 border-y border-white/10">
        {invoice && (
          <Line
            label="Next invoice so far"
            value={new Intl.NumberFormat("en-AU", {
              style: "currency",
              currency: invoice.currency.toUpperCase(),
            }).format(invoice.amount_due / 100)}
          />
        )}
        {subscription && (
          <Line
            label={subscription.cancel_at_period_end ? "Subscription ends" : billing.free ? "First bill" : "Next bill"}
            value={formatDate(subscription.current_period_end)}
          />
        )}
      </dl>
      <div>
        <Button variant="glass" size="xl" className="w-full sm:w-auto" onClick={() => open("portal")} disabled={isOpening}>
          {isOpening ? "Opening..." : "Card, invoices and cancelling"}
          <ExternalLink aria-hidden />
        </Button>
      </div>
      {error && <p role="alert" className="text-red-300">{error}</p>}
    </Card>
  )
}

const INCLUDED = [
  "See which suburb each scan came from",
  "Show ads to people who scanned, with Meta Pixel",
  "Send scans to Meta even when the browser blocks the Pixel",
]

/** Shown until there is a live subscription */
function Setup({ billing }: { billing: BillingStatus }) {
  const { pricing, free, missed_leads_count: missedLeads } = billing
  const { open, isOpening, error } = useStripeRedirect()
  return (
    <div className="space-y-6">
      <PageHeader
        title="Billing"
        description={
          free
            ? "Everything is on and free right now."
            : "Your QR codes work now. Subscribe to turn on full tracking."
        }
      />
      <div className="max-w-xl">
        <FreeMonthsCard billing={billing} />
      </div>
      <Card variant="glass" className="max-w-xl gap-5 p-5 md:p-8">
        <div>
          {free ? (
            <h2 className="text-xl font-semibold">Keep full tracking after your free time</h2>
          ) : (
            <p className="text-3xl font-semibold">{describePricing(pricing)}</p>
          )}
          <p className="mt-1 text-white/75">
            {free
              ? `Add a card now and pay nothing until ${formatDate(firstCharge(free.ends_at))}. Cancel any time.`
              : "In AUD. Cancel any time."}
            {pricing.per_scan_aud > 0 &&
              " You pay once per person per code, and scan charges stop at a monthly limit you control ($5,000 to start)."}
          </p>
        </div>
        <ul className="space-y-3">
          {INCLUDED.map((text) => (
            <li key={text} className="flex gap-3">
              <Check className="mt-0.5 h-5 w-5 shrink-0 text-emerald-300" aria-hidden />
              {text}
            </li>
          ))}
        </ul>
        {missedLeads > 0 && (
          <p className="text-amber-100">
            {missedLeads} recent scan{missedLeads === 1 ? "" : "s"} had no ad tracking.
          </p>
        )}
        <Button variant="glass-solid" size="xl" className="w-full" onClick={() => open("setup")} disabled={isOpening}>
          {isOpening && <Loader2 className="animate-spin" />}
          {isOpening ? "Opening Stripe..." : free ? "Add a card" : "Subscribe"}
        </Button>
        {error && <p role="alert" className="text-red-300">{error}</p>}
        <p className="text-sm text-white/75">Stripe handles your card. We never see or store it.</p>
      </Card>
    </div>
  )
}
