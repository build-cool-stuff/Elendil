"use client"

import { useState, type FormEvent } from "react"
import useSWR from "swr"
import { toast } from "sonner"
import { Button, Card } from "shared-components"
import { ArrowRight, Loader2 } from "lucide-react"
import { PageHeader } from "@/components/app-shell"
import { calculateSpend, describePricing, formatAud, type Pricing } from "@/lib/billing/pricing"
import { priceChangeSchema } from "@/lib/validation/pricing"

interface PricingData {
  current: Pricing
  original: Pricing
  history: (Pricing & { id: string; created_at: string })[]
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
            key={`${data.current.flat_monthly_aud}-${data.current.per_scan_aud}`}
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
  // Set while reviewing. One id per review, so a retry cannot save twice.
  const [requestId, setRequestId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  const next: Pricing = { flat_monthly_aud: toAmount(flat), per_scan_aud: toAmount(perScan) }
  const isChanged =
    next.flat_monthly_aud !== current.flat_monthly_aud || next.per_scan_aud !== current.per_scan_aud

  const review = (e: FormEvent) => {
    e.preventDefault()
    const id = crypto.randomUUID()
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
        toast.success("New price is live")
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

        <ExampleBills current={current} next={isChanged ? next : null} />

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
          <div className="space-y-4 rounded-xl bg-white/[0.06] p-4" role="group" aria-label="Confirm new price">
            <div>
              <p className="text-lg font-semibold">New price: {describePricing(next)}</p>
              <p className="mt-1 text-white/80">
                It applies to everyone who subscribes from now on.
                {subscribers.total > 0 &&
                  ` ${people(subscribers.total)} already subscribed will keep the price they signed up for.`}
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Button type="button" variant="glass-solid" size="xl" onClick={save} disabled={isSaving} autoFocus>
                {isSaving && <Loader2 className="animate-spin" />}
                {isSaving ? "Saving..." : "Set new price"}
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
            previous={history[i + 1] ?? original}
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
  change: Pricing & { created_at: string }
  previous: Pricing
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
      </dl>
    </li>
  )
}

function Change({ label, from, to }: { label: string; from: number; to: number }) {
  return (
    <div className="flex items-center gap-2 tabular-nums">
      <dt className="text-white/75">{label}</dt>
      <dd className="flex items-center gap-2">
        {from === to ? (
          <span>{formatAud(to)}, no change</span>
        ) : (
          <>
            <span className="text-white/75">{formatAud(from)}</span>
            <ArrowRight className="h-4 w-4 text-white/60" aria-label="to" />
            <span className="font-semibold">{formatAud(to)}</span>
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
