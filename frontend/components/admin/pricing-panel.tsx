"use client"

import { useState, type FormEvent } from "react"
import useSWR from "swr"
import { toast } from "sonner"
import { Button, Card } from "shared-components"
import { ArrowRight, Loader2 } from "lucide-react"
import { PageHeader } from "@/components/app-shell"
import { Switch } from "@/components/switch"
import { MAX_FREE_MONTHS, describeFreeMonths } from "@/lib/billing/free-months"
import { calculateSpend, describePricing, formatAud, type Pricing } from "@/lib/billing/pricing"
import { priceChangeSchema } from "@/lib/validation/pricing"

type Offer = Pricing & { free_months: number }

interface PricingData {
  current: Offer
  original: Pricing
  history: (Offer & { id: string; created_at: string })[]
  subscribers: { total: number; on_other_price: number }
}

const EXAMPLE_SCANS = [20, 100, 500]

const fetcher = async (url: string): Promise<PricingData> => {
  const res = await fetch(url)
  if (!res.ok) throw new Error("Failed to load prices")
  return res.json()
}

const people = (n: number) => `${n} customer${n === 1 ? "" : "s"}`

export function PricingPanel() {
  const { data, error, mutate } = useSWR("/api/admin/pricing", fetcher)

  return (
    <div className="space-y-6">
      <PageHeader title="Pricing" description="Set what new customers pay. All prices are in AUD." />
      {data ? (
        <>
          {/* A new price resets the form */}
          <PriceForm
            key={`${data.current.flat_monthly_aud}-${data.current.per_scan_aud}-${data.current.free_months}`}
            data={data}
            onSaved={(next) => mutate(next, false)}
          />
          <PriceHistory data={data} />
        </>
      ) : error ? (
        <Card variant="glass" className="items-start p-6">
          <p>Could not load the prices.</p>
          <Button variant="glass" onClick={() => mutate()}>Try again</Button>
        </Card>
      ) : (
        <Card variant="glass" className="h-80 animate-pulse" aria-label="Loading prices" />
      )}
    </div>
  )
}

function PriceForm({ data, onSaved }: { data: PricingData; onSaved: (data: PricingData) => void }) {
  const { current, subscribers } = data
  const [flat, setFlat] = useState(String(current.flat_monthly_aud))
  const [perScan, setPerScan] = useState(String(current.per_scan_aud))
  const [isFreeOn, setIsFreeOn] = useState(current.free_months > 0)
  const [months, setMonths] = useState(String(current.free_months || 1))
  // Set while reviewing. One id per review, so a retry cannot save twice.
  const [requestId, setRequestId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  const next: Offer = {
    flat_monthly_aud: toAmount(flat),
    per_scan_aud: toAmount(perScan),
    free_months: isFreeOn ? toAmount(months) : 0,
  }
  const isPriceChanged =
    next.flat_monthly_aud !== current.flat_monthly_aud || next.per_scan_aud !== current.per_scan_aud
  const isChanged = isPriceChanged || next.free_months !== current.free_months

  const review = (e: FormEvent) => {
    e.preventDefault()
    const id = crypto.randomUUID()
    if (isFreeOn && !(next.free_months >= 1)) {
      setError("Set at least 1 free month, or turn free months off")
      return
    }
    const parsed = priceChangeSchema.safeParse({ request_id: id, ...next })
    if (!parsed.success) {
      setError(parsed.error.issues[0].message)
      return
    }
    setError(null)
    setRequestId(id)
  }

  const save = async () => {
    setIsSaving(true)
    setError(null)
    try {
      const res = await fetch("/api/admin/pricing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ request_id: requestId, ...next }),
      })
      const body = await res.json().catch(() => ({}))
      if (res.ok) {
        toast.success(isPriceChanged ? "New price is live" : "Free months saved")
        onSaved(body)
        return
      }
      setError(body.error || "Price not changed. Please try again.")
    } catch {
      setError("Could not reach the server. Check your connection and try again.")
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Card variant="glass" className="p-4 md:p-6">
      <form onSubmit={review} className="space-y-6" noValidate>
        <fieldset disabled={requestId !== null} className="grid gap-5 sm:grid-cols-2">
          <legend className="sr-only">New prices</legend>
          <MoneyField
            id="flat-price"
            label="Flat price"
            unit="per month"
            hint="Everyone pays this, even with no scans. Use 0 for none."
            value={flat}
            onChange={setFlat}
          />
          <MoneyField
            id="scan-price"
            label="Variable price"
            unit="per scan"
            hint="Added for each new person who scans a code. Use 0 for none."
            value={perScan}
            onChange={setPerScan}
          />
        </fieldset>

        <fieldset disabled={requestId !== null} className="space-y-4 rounded-xl border border-white/15 p-4">
          <legend className="sr-only">Free months</legend>
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="font-medium">Free months</p>
              <p className="mt-1 text-sm text-white/75">
                {isFreeOn
                  ? "Accounts pay nothing and get every feature. No card is needed."
                  : "Off. Accounts must subscribe to get full tracking."}
              </p>
            </div>
            <Switch label="Free months" checked={isFreeOn} onChange={setIsFreeOn} />
          </div>
          {isFreeOn && (
            <div className="flex items-center gap-3">
              <input
                id="free-months"
                aria-label="Number of free months"
                aria-describedby="free-months-hint"
                inputMode="numeric"
                autoComplete="off"
                value={months}
                onChange={(e) => setMonths(e.target.value.replace(/\D/g, "").slice(0, 2))}
                className="!text-xl h-14 w-20 rounded-xl border border-white/25 bg-black/25 px-4 font-semibold tabular-nums text-white disabled:text-white/75"
              />
              <span id="free-months-hint" className="text-white/75">
                month{months === "1" ? "" : "s"} free (1 to {MAX_FREE_MONTHS})
              </span>
            </div>
          )}
        </fieldset>

        <ExampleBills current={current} next={isPriceChanged ? next : null} />

        {error && (
          <p role="alert" className="text-red-300">
            {error}
          </p>
        )}

        {requestId === null ? (
          <Button type="submit" variant="glass-solid" size="xl" className="w-full sm:w-auto" disabled={!isChanged}>
            Review change
          </Button>
        ) : (
          <div className="space-y-4 rounded-xl bg-white/[0.06] p-4" role="group" aria-label="Confirm change">
            <div>
              <p className="text-lg font-semibold">
                {isPriceChanged ? "New price" : "Price stays"}: {describePricing(next)}
              </p>
              <p className="mt-1 font-medium">
                {next.free_months > 0
                  ? `Every account without a paid plan gets ${describeFreeMonths(next.free_months)}.`
                  : "No free months for new accounts."}
              </p>
              <p className="mt-1 text-white/80">
                {next.free_months > 0
                  ? "Existing accounts start now and new ones start when they join. Each account gets this once, and you cannot take it back. After that they pay the price above if they add a card."
                  : current.free_months > 0
                    ? "Accounts already in their free months keep them."
                    : "This applies to everyone who subscribes from now on."}
                {isPriceChanged &&
                  current.free_months > 0 &&
                  " Accounts in their free months keep the price they were shown."}
                {isPriceChanged &&
                  subscribers.total > 0 &&
                  ` ${people(subscribers.total)} already subscribed will keep the price they signed up for.`}
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Button type="button" variant="glass-solid" size="xl" onClick={save} disabled={isSaving} autoFocus>
                {isSaving && <Loader2 className="animate-spin" />}
                {isSaving ? "Saving..." : isPriceChanged ? "Set new price" : "Save free months"}
              </Button>
              <Button type="button" variant="glass" size="xl" onClick={() => setRequestId(null)} disabled={isSaving}>
                Keep editing
              </Button>
            </div>
          </div>
        )}
      </form>
    </Card>
  )
}

/** Empty or bad text becomes NaN, which the schema rejects */
const toAmount = (text: string) => (text.trim() === "" ? NaN : Number(text))

function MoneyField({
  id,
  label,
  unit,
  hint,
  value,
  onChange,
}: {
  id: string
  label: string
  unit: string
  hint: string
  value: string
  onChange: (value: string) => void
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-2 block font-medium">
        {label}
      </label>
      <div className="flex h-14 items-center rounded-xl border border-white/25 bg-black/25 px-4 focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-400/60">
        <span className="text-xl text-white/75" aria-hidden>$</span>
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          aria-describedby={`${id}-hint`}
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, ""))}
          className="!text-xl h-full min-w-0 flex-1 bg-transparent px-2 font-semibold tabular-nums text-white outline-none disabled:text-white/75"
        />
        <span className="shrink-0 text-sm text-white/75">{unit}</span>
      </div>
      <p id={`${id}-hint`} className="mt-2 text-sm text-white/75">
        {hint}
      </p>
    </div>
  )
}

function ExampleBills({ current, next }: { current: Pricing; next: Pricing | null }) {
  const bill = (pricing: Pricing, scans: number) => {
    const total = calculateSpend(pricing, scans)
    return Number.isFinite(total) ? formatAud(total) : "-"
  }
  return (
    <table className="w-full max-w-lg text-sm">
      <caption className="pb-2 text-left text-base font-medium">What a customer pays in a month</caption>
      <thead>
        <tr className="text-white/75">
          <th scope="col" className="py-2 text-left font-normal">Scans</th>
          <th scope="col" className="py-2 text-right font-normal">Now</th>
          {next && <th scope="col" className="py-2 text-right font-normal">New</th>}
        </tr>
      </thead>
      <tbody className="tabular-nums">
        {EXAMPLE_SCANS.map((scans) => (
          <tr key={scans} className="border-t border-white/10">
            <td className="py-2.5">{scans}</td>
            <td className={`py-2.5 text-right ${next ? "text-white/75" : ""}`}>{bill(current, scans)}</td>
            {next && <td className="py-2.5 text-right font-semibold">{bill(next, scans)}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function PriceHistory({ data }: { data: PricingData }) {
  const { history, original, subscribers } = data
  return (
    <Card variant="glass" className="gap-4 p-4 md:p-6">
      <div>
        <h2 className="text-lg font-semibold">Price history</h2>
        {subscribers.on_other_price > 0 && (
          <p className="mt-1 text-sm text-white/75">
            {people(subscribers.on_other_price)} still on an older price.
          </p>
        )}
      </div>
      <ol className="divide-y divide-white/10">
        {history.map((change, i) => (
          <HistoryRow
            key={change.id}
            change={change}
            previous={history[i + 1] ?? { ...original, free_months: 0 }}
            isCurrent={i === 0}
          />
        ))}
        <li className="flex flex-col gap-1 py-4 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-white/75">
            Original price
            {history.length === 0 && <CurrentTag />}
          </p>
          <p>{describePricing(original)}</p>
        </li>
      </ol>
    </Card>
  )
}

function HistoryRow({
  change,
  previous,
  isCurrent,
}: {
  change: Offer & { created_at: string }
  previous: Offer
  isCurrent: boolean
}) {
  return (
    <li className="flex flex-col gap-2 py-4 first:pt-0 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-white/75">
        <time dateTime={change.created_at}>
          {new Date(change.created_at).toLocaleString("en-AU", { dateStyle: "medium", timeStyle: "short" })}
        </time>
        {isCurrent && <CurrentTag />}
      </p>
      <dl className="flex flex-col gap-1 sm:items-end">
        <Change label="Flat" from={previous.flat_monthly_aud} to={change.flat_monthly_aud} />
        <Change label="Per scan" from={previous.per_scan_aud} to={change.per_scan_aud} />
        {(previous.free_months > 0 || change.free_months > 0) && (
          <Change label="Free months" from={previous.free_months} to={change.free_months} format={String} />
        )}
      </dl>
    </li>
  )
}

function Change({
  label,
  from,
  to,
  format = formatAud,
}: {
  label: string
  from: number
  to: number
  format?: (n: number) => string
}) {
  return (
    <div className="flex items-center gap-2 tabular-nums">
      <dt className="text-white/75">{label}</dt>
      <dd className="flex items-center gap-2">
        {from === to ? (
          <span>{format(to)}, no change</span>
        ) : (
          <>
            <span className="text-white/75">{format(from)}</span>
            <ArrowRight className="h-4 w-4 text-white/60" aria-label="to" />
            <span className="font-semibold">{format(to)}</span>
          </>
        )}
      </dd>
    </div>
  )
}

const CurrentTag = () => (
  <span className="ml-2 rounded-md bg-emerald-500/20 px-2 py-0.5 text-sm font-medium text-emerald-200">
    Current
  </span>
)
