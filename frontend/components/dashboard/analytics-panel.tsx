"use client"

import Link from "next/link"
import { Card, Button } from "shared-components"
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import { BarChart3 } from "lucide-react"
import {
  AnalyticsError,
  AnalyticsHeader,
  useFilteredAnalytics,
} from "@/components/dashboard/analytics-filters"
import type { Analytics } from "@/hooks/use-analytics"

const ACCENT = "#7cc4ff"
const AXIS = { fill: "rgba(255,255,255,0.8)", fontSize: 12 }
const number = new Intl.NumberFormat("en-AU")

const formatDay = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-AU", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  })

const formatHour = (hour: number) => `${hour % 12 || 12}${hour < 12 ? "am" : "pm"}`

/** Days with no scans are missing from the query. Show them as zero. */
function fillDays(rows: Analytics["by_day"], days: number) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(new Date())
  const end = new Date(`${today}T00:00:00Z`)
  const start = days
    ? new Date(end.getTime() - (days - 1) * 86400000)
    : new Date(`${rows[0]?.date ?? today}T00:00:00Z`)
  const byDate = new Map(rows.map((row) => [row.date, row]))
  const out: Analytics["by_day"] = []
  for (let t = start.getTime(); t <= end.getTime(); t += 86400000) {
    const date = new Date(t).toISOString().slice(0, 10)
    out.push(byDate.get(date) ?? { date, scans: 0, visitors: 0 })
  }
  return out
}

interface TooltipRow {
  date?: string
  hour?: number
  scans: number
  visitors?: number
}

function ChartTooltip({ active, payload }: { active?: boolean; payload?: { payload: TooltipRow }[] }) {
  const row = payload?.[0]?.payload
  if (!active || !row) return null
  return (
    <div className="rounded-lg bg-zinc-900 px-3 py-2 text-sm text-white shadow-lg">
      <p className="text-white/80">{row.date ? formatDay(row.date) : formatHour(row.hour ?? 0)}</p>
      <p className="font-medium">{number.format(row.scans)} scans</p>
      {row.visitors !== undefined && <p>{number.format(row.visitors)} people</p>}
    </div>
  )
}

function Stat({ label, value, previous }: { label: string; value: number; previous?: number }) {
  const change = previous ? Math.round(((value - previous) / previous) * 100) : null
  return (
    <div className="min-w-0 px-4 first:pl-0">
      <p className="text-white/80 text-xs md:text-sm">{label}</p>
      <p className="text-2xl md:text-4xl font-bold text-white">{number.format(value)}</p>
      {change !== null && (
        <p className="text-white/80 text-xs md:text-sm mt-1">
          {change === 0
            ? "Same as last period"
            : `${change > 0 ? "Up" : "Down"} ${Math.abs(change)}% on last period`}
        </p>
      )}
    </div>
  )
}

/** Ranked list with a bar under each row. Also serves as the table view. */
function RankedBars({
  rows,
}: {
  rows: { key: string; label: string; detail?: string; scans: number }[]
}) {
  const max = Math.max(1, ...rows.map((row) => row.scans))
  return (
    <ul className="space-y-3">
      {rows.map((row) => (
        <li key={row.key}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate text-white">
              {row.label}
              {row.detail && <span className="text-white/75"> {row.detail}</span>}
            </span>
            <span className="shrink-0 tabular-nums text-white">{number.format(row.scans)}</span>
          </div>
          <div className="mt-1 h-1.5 rounded-full bg-black/35">
            <div
              className="h-full rounded-full"
              style={{ width: `${(row.scans / max) * 100}%`, background: ACCENT }}
            />
          </div>
        </li>
      ))}
    </ul>
  )
}

export function AnalyticsPanel() {
  const filters = useFilteredAnalytics()
  const { data, error, isLoading, days } = filters

  return (
    <div className="space-y-6">
      <AnalyticsHeader
        title="Analytics"
        subtitle="See which signs, flyers and letterbox drops get scanned"
        filters={filters}
      />

      {error && !data ? (
        <AnalyticsError onRetry={filters.retry} />
      ) : isLoading || !data ? (
        <Card variant="glass" className="h-80 animate-pulse p-6" />
      ) : data.totals.scans === 0 ? (
        <Card variant="glass" className="p-6">
          <div className="text-center py-12">
            <BarChart3 className="w-12 h-12 text-white/75 mx-auto mb-4" />
            <h3 className="text-xl font-semibold text-white mb-2">No scans in this range</h3>
            <p className="text-white/80 max-w-md mx-auto mb-6">
              New scans show up here within a minute. Try a longer range, or scan one of your own codes to
              test it.
            </p>
            <Button variant="glass-solid" asChild>
              <Link href="/dashboard/qr-codes">Go to QR codes</Link>
            </Button>
          </div>
        </Card>
      ) : (
        <Results data={data} days={days} />
      )}
    </div>
  )
}

function Results({ data, days }: { data: Analytics; days: number }) {
  const daily = fillDays(data.by_day, days)
  const scansByHour = new Map(data.by_hour.map((row) => [row.hour, row.scans]))
  const hourly = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    scans: scansByHour.get(hour) ?? 0,
  }))
  const busiest = hourly.reduce((a, b) => (b.scans > a.scans ? b : a))

  return (
    <>
      <Card variant="glass" className="p-4 md:p-6">
        <div className="grid grid-cols-3 divide-x divide-white/15 mb-6">
          <Stat label="Scans" value={data.totals.scans} previous={data.previous?.scans} />
          <Stat label="People" value={data.totals.visitors} previous={data.previous?.visitors} />
          <div className="min-w-0 pl-4">
            <p className="text-white/80 text-xs md:text-sm">Busiest hour</p>
            <p className="text-2xl md:text-4xl font-bold text-white">{formatHour(busiest.hour)}</p>
          </div>
        </div>
        <h3 className="text-white font-semibold mb-3">Scans per day</h3>
        <div className="h-64 rounded-xl bg-black/40 p-3">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={daily} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
              <CartesianGrid stroke="rgba(255,255,255,0.12)" vertical={false} />
              <XAxis
                dataKey="date"
                tickFormatter={formatDay}
                tick={AXIS}
                tickLine={false}
                axisLine={false}
                minTickGap={32}
              />
              <YAxis allowDecimals={false} tick={AXIS} tickLine={false} axisLine={false} />
              <Tooltip cursor={{ stroke: "rgba(255,255,255,0.4)" }} content={<ChartTooltip />} />
              <Area
                dataKey="scans"
                type="linear"
                stroke={ACCENT}
                strokeWidth={2}
                fill={ACCENT}
                fillOpacity={0.15}
                dot={daily.length === 1 ? { r: 4, fill: ACCENT } : false}
                activeDot={{ r: 5, fill: ACCENT }}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card variant="glass" className="p-4 md:p-6">
          <h3 className="text-white font-semibold mb-3">Time of day (Sydney time)</h3>
          <div className="h-52 rounded-xl bg-black/40 p-3">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={hourly}
                margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
                barCategoryGap={2}
              >
                <CartesianGrid stroke="rgba(255,255,255,0.12)" vertical={false} />
                <XAxis
                  dataKey="hour"
                  tickFormatter={formatHour}
                  tick={AXIS}
                  tickLine={false}
                  axisLine={false}
                  interval={5}
                />
                <YAxis allowDecimals={false} tick={AXIS} tickLine={false} axisLine={false} />
                <Tooltip cursor={{ fill: "rgba(255,255,255,0.08)" }} content={<ChartTooltip />} />
                <Bar dataKey="scans" fill={ACCENT} radius={[4, 4, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card variant="glass" className="p-4 md:p-6">
          <h3 className="text-white font-semibold mb-4">Devices</h3>
          <RankedBars
            rows={data.by_device.map((row) => ({
              key: row.device,
              label: row.device[0].toUpperCase() + row.device.slice(1),
              scans: row.scans,
            }))}
          />
        </Card>

        <Card variant="glass" className="p-4 md:p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-white font-semibold">Top suburbs</h3>
            <Link href="/dashboard/map" className="-my-3 py-3 text-sm text-white underline underline-offset-4">
              Open map
            </Link>
          </div>
          {data.by_location.length ? (
            <RankedBars
              rows={data.by_location.slice(0, 8).map((row) => ({
                key: `${row.name}-${row.postcode}`,
                label: row.name,
                detail: [row.state, row.postcode].filter(Boolean).join(" "),
                scans: row.scans,
              }))}
            />
          ) : (
            <p className="text-white/80 text-sm">No location data for these scans.</p>
          )}
        </Card>

        <Card variant="glass" className="p-4 md:p-6">
          <h3 className="text-white font-semibold mb-4">QR codes</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-white">
              <thead>
                <tr className="text-left text-white/80">
                  <th className="pb-2 font-normal">Name</th>
                  <th className="pb-2 pl-3 text-right font-normal">Scans</th>
                  <th className="pb-2 pl-3 text-right font-normal">People</th>
                  <th className="pb-2 pl-3 text-right font-normal">Last scan</th>
                </tr>
              </thead>
              <tbody>
                {data.by_campaign.slice(0, 10).map((row) => (
                  <tr key={row.id} className="border-t border-white/10">
                    <td className="max-w-40 truncate py-2">{row.name}</td>
                    <td className="py-2 pl-3 text-right tabular-nums">{number.format(row.scans)}</td>
                    <td className="py-2 pl-3 text-right tabular-nums">{number.format(row.visitors)}</td>
                    <td className="whitespace-nowrap py-2 pl-3 text-right">
                      {row.last_scan
                        ? new Date(row.last_scan).toLocaleDateString("en-AU", {
                            day: "numeric",
                            month: "short",
                          })
                        : "None"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </>
  )
}
