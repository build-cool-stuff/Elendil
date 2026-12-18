"use client"

import Link from "next/link"
import useSWR from "swr"
import { Button, Card } from "shared-components"
import { ChevronRight } from "lucide-react"
import { PageHeader } from "@/components/app-shell"
import { formatAud } from "@/lib/billing/pricing"

interface Stats {
  users: { total: number; new_30d: number }
  campaigns: { total: number; active: number }
  scans: { total: number; last_30d: number; last_7d: number; billable_30d: number }
  revenue: { last_30d_aud: number }
  billing: { active_subscribers: number }
  support: { open_tickets: number }
  tasks: { pending: number }
}

const fetcher = async (url: string): Promise<Stats> => {
  const res = await fetch(url)
  if (!res.ok) throw new Error("Failed to load stats")
  return res.json()
}

const count = (n: number) => n.toLocaleString("en-AU")

export default function AdminDashboard() {
  const { data: stats, error, mutate } = useSWR("/api/admin/stats", fetcher)

  return (
    <div className="space-y-6">
      <PageHeader title="Overview" description="The last 30 days" />
      {stats ? (
        <Overview stats={stats} />
      ) : error ? (
        <Card variant="glass" className="items-start p-6">
          <p>Could not load your numbers.</p>
          <Button variant="glass" onClick={() => mutate()}>Try again</Button>
        </Card>
      ) : (
        <Card variant="glass" className="h-64 animate-pulse" aria-label="Loading" />
      )}
    </div>
  )
}

function Overview({ stats }: { stats: Stats }) {
  const todo = [
    { label: "Open tickets", value: stats.support.open_tickets, href: "/admin/tickets?status=open" },
    { label: "Tasks to do", value: stats.tasks.pending, href: "/admin/tasks" },
  ]
  return (
    <>
      <Card variant="glass" className="gap-0 p-4 md:p-6">
        <p className="text-white/75">Estimated revenue (AUD)</p>
        <p className="text-4xl font-semibold tabular-nums">{formatAud(stats.revenue.last_30d_aud)}</p>
        <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-5 border-t border-white/10 pt-5 lg:grid-cols-4">
          <Figure label="Subscribers" value={count(stats.billing.active_subscribers)} note={`of ${count(stats.users.total)} users`} />
          <Figure label="New users" value={count(stats.users.new_30d)} note={`${count(stats.users.total)} in total`} />
          <Figure label="Scans" value={count(stats.scans.last_30d)} note={`${count(stats.scans.last_7d)} in the last week`} />
          <Figure label="Live QR codes" value={count(stats.campaigns.active)} note={`${count(stats.campaigns.total)} made`} />
        </dl>
      </Card>

      <Card variant="glass" className="gap-0 divide-y divide-white/10 overflow-hidden py-0">
        {todo.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="flex min-h-14 items-center justify-between gap-4 px-4 hover:bg-white/5 md:px-6"
          >
            {item.label}
            <span className="flex items-center gap-2 font-semibold tabular-nums">
              {item.value}
              <ChevronRight className="h-4 w-4 text-white/60" aria-hidden />
            </span>
          </Link>
        ))}
      </Card>
    </>
  )
}

function Figure({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div>
      <dt className="text-sm text-white/75">{label}</dt>
      <dd>
        <span className="block text-2xl font-semibold tabular-nums">{value}</span>
        <span className="text-sm text-white/75">{note}</span>
      </dd>
    </div>
  )
}
