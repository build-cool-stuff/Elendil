"use client"

/**
 * Notice-Only Bridge Page for QR Code Redirects
 *
 * Instead of a forced "Accept" button (which adds friction), this page uses a
 * "Presented Notice" approach - a small banner satisfies transparency requirements
 * while the high-precision BigDataCloud API and Meta Pixel fire in the background.
 *
 * Route: /go/[slug]/bridge
 *
 * Flow:
 * 1. Page loads immediately
 * 2. Background: Fetch precision geo from BigDataCloud
 * 3. Background: Fire Meta Pixel + CAPI event
 * 4. Background: Record scan with granular location data
 * 5. Auto-redirect when tracking completes (no user action needed)
 */

import { useEffect, useState, useCallback, useRef, Suspense } from "react"
import { useSearchParams, useParams } from "next/navigation"
import { isSafeHttpUrl } from "@/lib/validation/url"

interface CampaignData {
  id: string
  name: string
  destination_url: string
  bridge_duration_ms: number
}

const MAX_WAIT_MS = 2000
const PIXEL_SEND_MS = 300

interface TrackingStatus {
  geoComplete: boolean
  pixelComplete: boolean
  scanRecorded: boolean
}

/**
 * Add Meta's fbq stub and start downloading fbevents.js. Sends nothing by
 * itself: events only go out after init, which waits for a verified scan.
 */
function loadPixelScript() {
  if (typeof window === "undefined") return
  const w = window as any
    // Ensure fbq stub exists for immediate queueing
    if (!w.fbq) {
      const fbq = function (...args: any[]) {
        if ((fbq as any).callMethod) {
          return (fbq as any).callMethod.apply(fbq, args)
        }
        ;(fbq as any).queue.push(args)
      } as any
      fbq.queue = []
      fbq.loaded = true
      fbq.version = "2.0"
      fbq.push = fbq
      w.fbq = fbq
      w._fbq = fbq
    }

    // Load Meta Pixel script once
    if (!document.getElementById("meta-pixel-base")) {
      const script = document.createElement("script")
      script.id = "meta-pixel-base"
      script.async = true
      script.src = "https://connect.facebook.net/en_US/fbevents.js"
      document.head.appendChild(script)
    }

}

function BridgeContent() {
  const searchParams = useSearchParams()
  const params = useParams()
  const eventId = searchParams.get("eid")
  const token = searchParams.get("t")
  const slug = params.slug as string
  const hasTracked = useRef(false)
  const redirectStartedAt = useRef<number>(0)
  const pixelFired = useRef(false)
  const [minTimeUp, setMinTimeUp] = useState(false)

  const [campaign, setCampaign] = useState<CampaignData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [trackingStatus, setTrackingStatus] = useState<TrackingStatus>({
    geoComplete: false,
    pixelComplete: false,
    scanRecorded: false,
  })

  // Fetch campaign data
  useEffect(() => {
    if (!slug) {
      setError("Invalid link")
      return
    }

    fetch(`/api/go/${slug}`)
      .then((res) => {
        if (!res.ok) throw new Error("Campaign not found")
        return res.json()
      })
      .then((data: CampaignData) => {
        // Never follow javascript: or other non-web links
        if (!isSafeHttpUrl(data.destination_url)) throw new Error("Unsafe destination")
        setCampaign(data)
      })
      .catch(() => setError("This link is no longer active"))
  }, [slug])

  // Fire Meta Pixel (client-side). Only called with the Pixel ID /track returns
  // for a verified scan on a paid plan.
  const firePixel = useCallback((pixelId: string | null) => {
    if (!campaign || !pixelId) {
      setTrackingStatus((prev) => ({ ...prev, pixelComplete: true }))
      return
    }

    if (typeof window === "undefined") {
      return
    }

    const w = window as any
    loadPixelScript()

    const fbq = w.fbq as (...args: any[]) => void
    const pixelInitKey = `__elendil_pixel_${pixelId}`
    if (!w[pixelInitKey]) {
      fbq("init", pixelId)
      fbq("trackSingle", pixelId, "PageView")
      w[pixelInitKey] = true
    }

    // Fire QRCodeScan custom event with optional deduplication event_id
    const eventParams = {
      campaign_id: campaign.id,
      campaign_name: campaign.name,
    }

    if (eventId) {
      fbq("trackSingleCustom", pixelId, "QRCodeScan", eventParams, { eventID: eventId })
    } else {
      fbq("trackSingleCustom", pixelId, "QRCodeScan", eventParams)
    }
    pixelFired.current = true

    setTrackingStatus((prev) => ({ ...prev, pixelComplete: true }))
  }, [campaign, eventId])

  // Record scan with precision geo (calls backend which uses BigDataCloud)
  const recordPrecisionScan = useCallback(async () => {
    if (!campaign || !slug || hasTracked.current) return
    hasTracked.current = true

    try {
      // Call the precision tracking endpoint
      const res = await fetch(`/api/go/${slug}/track`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        keepalive: true,
        body: JSON.stringify({
          token,
          referrer: document.referrer || null,
        }),
      })
      const data = res.ok ? await res.json().catch(() => null) : null
      firePixel(typeof data?.pixel_id === "string" ? data.pixel_id : null)

      setTrackingStatus((prev) => ({
        ...prev,
        geoComplete: true,
        scanRecorded: true,
      }))
    } catch (error) {
      console.error("Failed to record scan:", error)
      firePixel(null)
      // Still mark as complete to allow redirect
      setTrackingStatus((prev) => ({
        ...prev,
        geoComplete: true,
        scanRecorded: true,
      }))
    }
  }, [campaign, slug, token, firePixel])

  // Start tracking when campaign loads; download the Pixel script meanwhile
  useEffect(() => {
    if (campaign) {
      loadPixelScript()
      recordPrecisionScan()
    }
  }, [campaign, recordPrecisionScan])

  // Redirect once the minimum display time has passed and tracking is done,
  // and never later than MAX_WAIT_MS so a slow network cannot strand the visitor
  useEffect(() => {
    if (!campaign) return
    const delayMs = campaign.bridge_duration_ms || 800
    redirectStartedAt.current = Date.now()
    const minTimer = setTimeout(() => setMinTimeUp(true), delayMs)
    // replace(): Back returns to the camera app, not to this page
    const maxTimer = setTimeout(() => window.location.replace(campaign.destination_url), MAX_WAIT_MS)
    return () => {
      clearTimeout(minTimer)
      clearTimeout(maxTimer)
    }
  }, [campaign])

  useEffect(() => {
    if (!campaign || !minTimeUp || !trackingStatus.pixelComplete || !trackingStatus.scanRecorded) return
    // Give the Pixel a moment to send its queued events before leaving
    const timer = setTimeout(
      () => window.location.replace(campaign.destination_url),
      pixelFired.current ? PIXEL_SEND_MS : 0
    )
    return () => clearTimeout(timer)
  }, [campaign, minTimeUp, trackingStatus.pixelComplete, trackingStatus.scanRecorded])

  // Error state
  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white">
        <div className="text-center p-8">
          <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-red-50 flex items-center justify-center">
            <svg
              className="w-8 h-8 text-red-500"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </div>
          <h1 className="text-xl font-semibold text-neutral-900 mb-2">Link not available</h1>
          <p className="text-neutral-600">{error}</p>
        </div>
      </div>
    )
  }

  // Loading state with notice banner
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-white">
      {/* Notice Banner - Transparency requirement satisfied */}
      <div className="fixed top-0 left-0 right-0 bg-white border-b border-neutral-200">
        <div className="max-w-2xl mx-auto px-4 py-2 flex items-center justify-between">
          <p className="text-neutral-600 text-xs">
            We use analytics to improve our services.{" "}
            <span className="text-neutral-500">
              Redirecting automatically...
            </span>
          </p>
          {campaign && (
            <button
              onClick={() => (window.location.href = campaign.destination_url)}
              className="text-xs text-neutral-700 hover:text-neutral-900 underline transition-colors"
            >
              Skip
            </button>
          )}
        </div>
      </div>

      {/* Main content */}
      <div className="text-center p-8 max-w-sm w-full">
        {/* Loading spinner */}
        <div className="w-16 h-16 mx-auto mb-6 relative">
          <div className="absolute inset-0 rounded-full border-4 border-neutral-200" />
          <div className="absolute inset-0 rounded-full border-4 border-transparent border-t-neutral-900 animate-spin" />
          {/* Inner checkmark that appears when ready */}
          <div
            className={`absolute inset-0 flex items-center justify-center transition-opacity duration-300 ${
              trackingStatus.geoComplete && trackingStatus.pixelComplete
                ? "opacity-100"
                : "opacity-0"
            }`}
          >
            <svg
              className="w-8 h-8 text-neutral-900"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={3}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M5 13l4 4L19 7"
              />
            </svg>
          </div>
        </div>

        {/* Status text */}
        <h1 className="text-lg font-medium text-neutral-900 mb-2">
          {trackingStatus.geoComplete && trackingStatus.pixelComplete
            ? "Ready!"
            : "Preparing your destination..."}
        </h1>

        {campaign && (
          <p className="text-neutral-500 text-sm mb-6 truncate">
            {new URL(campaign.destination_url).hostname}
          </p>
        )}

        {/* Manual skip link */}
        {campaign && (
          <button
            onClick={() => (window.location.href = campaign.destination_url)}
            className="text-sm text-neutral-700 underline underline-offset-4 hover:text-neutral-900 transition-colors"
          >
            Click here if not redirected
          </button>
        )}
      </div>

      {/* Subtle branding */}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 text-neutral-400 text-xs">
        Powered by Elendil
      </div>
    </div>
  )
}

export default function BridgePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-white">
          <div className="text-center">
            <div className="w-12 h-12 mx-auto mb-4 border-4 border-neutral-200 border-t-neutral-900 rounded-full animate-spin" />
            <p className="text-neutral-600">Loading...</p>
          </div>
        </div>
      }
    >
      <BridgeContent />
    </Suspense>
  )
}
