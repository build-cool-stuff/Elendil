"use client"

import { useMemo } from "react"
import dynamic from "next/dynamic"
import { Card } from "shared-components"
import {
  AnalyticsError,
  AnalyticsHeader,
  useFilteredAnalytics,
} from "@/components/dashboard/analytics-filters"
import type { MappedLocation } from "@/components/dashboard/scan-map"

const ScanMap = dynamic(() => import("@/components/dashboard/scan-map"), {
  ssr: false,
  loading: () => <div className="h-[60vh] min-h-80 w-full animate-pulse rounded-2xl bg-white/10" />,
})

export function MapPanel() {
  const filters = useFilteredAnalytics()
  const { data, error, isLoading } = filters

  const locations = useMemo(
    () =>
      (data?.by_location ?? []).filter(
        (l): l is MappedLocation => l.latitude !== null && l.longitude !== null
      ),
    [data]
  )

  return (
    <div className="space-y-6">
      <AnalyticsHeader title="Scan map" subtitle="Bigger circles mean more scans" filters={filters} />

      {error && !data ? (
        <AnalyticsError onRetry={filters.retry} />
      ) : (
        <Card variant="glass" className="p-3 md:p-4">
          <ScanMap locations={locations} />
          <p className="px-1 pt-3 text-sm text-white/90">
            {!isLoading && locations.length === 0 && "No scans with a location in this range. "}
            Locations come from the phone&apos;s internet address, so they are approximate. Mobile data
            can show a nearby suburb or city.
            {!!data?.totals.vpn_scans && ` Scans through a VPN (${data.totals.vpn_scans}) are left out.`}
          </p>
        </Card>
      )}
    </div>
  )
}
