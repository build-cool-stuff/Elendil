/**
 * Saves a scan and, when it is billable, queues its usage event.
 * Call inside after(): the visitor is already on their way.
 */

import { createEdgeClient, type EdgeCampaignData } from './supabase-edge'
import type { PrecisionGeoData } from './bigdatacloud'
import type { DeviceInfo } from './user-agent'

/** One address can add at most this many billable scans per campaign per day */
const MAX_BILLABLE_PER_IP_PER_DAY = 10
const DEDUPE_WINDOW_MS = 24 * 60 * 60 * 1000

/** bill: charge it. waive: count it as a free month saving. none: leave it out. */
export type ScanCharge = 'bill' | 'waive' | 'none'

export interface ScanInput {
  campaign: EdgeCampaignData
  eventId: string
  visitorId: string
  ipHash: string
  geo: PrecisionGeoData
  device: DeviceInfo
  userAgent: string
  referrer: string | null
  cookieExpiresAt: Date
  isFirstScan: boolean
  charge: ScanCharge
}

/**
 * Cookies alone do not stop double charges: private tabs and in-app browsers
 * drop them. Treat the same address + browser within 24h as the same device.
 * When the check fails, do not bill.
 */
async function isRepeatDevice(input: ScanInput): Promise<boolean> {
  const { data, error } = await createEdgeClient()
    .from('scans')
    .select('user_agent')
    .eq('campaign_id', input.campaign.id)
    .eq('ip_address_hash', input.ipHash)
    .gte('scanned_at', new Date(Date.now() - DEDUPE_WINDOW_MS).toISOString())
    .limit(200)

  if (error) {
    console.error('[Scan] Repeat check failed, not billing:', error.message)
    return true
  }
  return (
    data.length >= MAX_BILLABLE_PER_IP_PER_DAY ||
    data.some((row) => row.user_agent === input.userAgent)
  )
}

export async function recordScan(input: ScanInput): Promise<void> {
  const { campaign, eventId, geo, device } = input
  const supabase = createEdgeClient()

  try {
    // A reloaded bridge page sends the same event again
    const { data: existing } = await supabase
      .from('scans')
      .select('id')
      .eq('meta_event_id', eventId)
      .limit(1)
    if (existing?.length) return

    const isHidden = geo.is_vpn || geo.is_proxy || geo.is_tor
    const billable =
      input.charge !== 'none' &&
      input.isFirstScan &&
      (input.charge === 'waive' || !!campaign.stripe_customer_id) &&
      !isHidden &&
      !(await isRepeatDevice(input))

    const { data: scan, error } = await supabase
      .from('scans')
      .insert({
        campaign_id: campaign.id,
        visitor_id: input.visitorId,
        ip_address_hash: input.ipHash,
        locality_name: geo.locality_name,
        city: geo.city,
        suburb: geo.locality_name || geo.city,
        postcode: geo.postcode,
        state: geo.state,
        state_code: geo.state_code,
        country: geo.country,
        country_code: geo.country_code,
        latitude: geo.latitude,
        longitude: geo.longitude,
        confidence_radius_km: geo.confidence_radius_km,
        geo_source: geo.geo_source,
        isp_name: geo.isp_name,
        network_type: geo.network_type,
        connection_type: geo.connection_type,
        is_vpn: geo.is_vpn,
        is_proxy: geo.is_proxy,
        is_tor: geo.is_tor,
        user_agent: input.userAgent,
        device_type: device.device_type,
        browser: device.browser,
        os: device.os,
        referrer: input.referrer,
        cookie_expires_at: input.cookieExpiresAt.toISOString(),
        is_first_scan: input.isFirstScan,
        meta_event_id: eventId,
        scanned_at: new Date().toISOString(),
      })
      .select('id')
      .single()

    if (error) {
      console.error('[Scan] Failed to record scan:', error.message)
      return
    }
    if (!billable) return

    // Write-ahead: the row exists before any Stripe call, so a lost request
    // is picked up later by the retry job.
    const { error: usageError } = await supabase.from('scan_usage_events').insert({
      scan_id: scan.id,
      user_id: campaign.user_id,
      stripe_customer_id: campaign.stripe_customer_id,
      idempotency_key: `scan_${eventId}`,
      status: input.charge === 'waive' ? 'waived' : 'pending',
      quantity: 1,
    })
    if (usageError) {
      console.error('[Scan] Failed to queue usage event:', usageError.message)
      return
    }
    // Stripe never hears about free scans
    if (input.charge === 'waive') return

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
    await fetch(`${appUrl}/api/billing/emit-usage`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-internal-api-key': process.env.INTERNAL_API_KEY || '',
      },
      body: JSON.stringify({ event_id: eventId }),
    })
  } catch (err) {
    console.error('[Scan] Recording failed:', err)
  }
}
