import useSWR from "swr"

export interface LocationStat {
  name: string
  postcode: string | null
  state: string | null
  latitude: number | null
  longitude: number | null
  scans: number
  visitors: number
}

export interface Analytics {
  totals: { scans: number; visitors: number; vpn_scans: number }
  previous: { scans: number; visitors: number } | null
  by_day: { date: string; scans: number; visitors: number }[]
  by_hour: { hour: number; scans: number }[]
  by_device: { device: string; scans: number }[]
  by_location: LocationStat[]
  by_campaign: {
    id: string
    name: string
    status: string
    scans: number
    visitors: number
    last_scan: string | null
  }[]
}

const fetcher = async (url: string): Promise<Analytics> => {
  const res = await fetch(url)
  if (!res.ok) throw new Error("Failed to load analytics")
  return res.json()
}

export function useAnalytics(days: number, campaignId: string) {
  const params = new URLSearchParams({ days: String(days) })
  if (campaignId) params.set("campaign_id", campaignId)

  const { data, error, isLoading, mutate } = useSWR(`/api/analytics?${params}`, fetcher, {
    refreshInterval: 60000,
    keepPreviousData: true,
  })
  return { data, error, isLoading, retry: () => mutate() }
}
