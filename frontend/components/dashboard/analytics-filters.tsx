"use client"

import { useState } from "react"
import { Card, Button } from "shared-components"
import { useCampaigns } from "@/hooks/use-campaigns"
import { useAnalytics } from "@/hooks/use-analytics"

const RANGES = [
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
  { days: 0, label: "All time" },
]

/** Filter state + data shared by the analytics and map pages */
export function useFilteredAnalytics() {
  const [days, setDays] = useState(30)
  const [campaignId, setCampaignId] = useState("")
  return { days, setDays, campaignId, setCampaignId, ...useAnalytics(days, campaignId) }
}

export function AnalyticsHeader({
  title,
  subtitle,
  filters,
}: {
  title: string
  subtitle: string
  filters: ReturnType<typeof useFilteredAnalytics>
}) {
  const { campaigns } = useCampaigns()

  return (
    <Card variant="glass" className="p-4 md:p-6">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div>
          <h2 className="text-2xl md:text-3xl font-bold text-white">{title}</h2>
          <p className="text-white/80 text-sm md:text-base">{subtitle}</p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <select
            aria-label="Campaign"
            value={filters.campaignId}
            onChange={(e) => filters.setCampaignId(e.target.value)}
            className="h-10 max-w-full sm:max-w-56 truncate rounded-xl border border-white/20 bg-white/10 px-3 text-sm text-white focus:outline-none focus:ring-2 focus:ring-white/40"
          >
            <option value="" className="bg-zinc-900">All campaigns</option>
            {campaigns.map((c) => (
              <option key={c.id} value={c.id} className="bg-zinc-900">{c.name}</option>
            ))}
          </select>
          <div className="flex gap-1.5" role="group" aria-label="Date range">
            {RANGES.map((range) => (
              <Button
                key={range.days}
                size="sm"
                variant={filters.days === range.days ? "glass-active" : "glass"}
                aria-pressed={filters.days === range.days}
                onClick={() => filters.setDays(range.days)}
                className="px-3"
              >
                {range.label}
              </Button>
            ))}
          </div>
        </div>
      </div>
    </Card>
  )
}

export function AnalyticsError({ onRetry }: { onRetry: () => void }) {
  return (
    <Card variant="glass" className="p-8 text-center">
      <p className="text-white mb-4">Could not load your scan data.</p>
      <Button variant="glass" onClick={onRetry}>Try again</Button>
    </Card>
  )
}
