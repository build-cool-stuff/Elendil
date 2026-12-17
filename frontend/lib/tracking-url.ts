/**
 * Base URL written into every new QR code.
 *
 * Fixed on purpose: a printed code cannot change, so it must never pick up a
 * preview-deployment address. To move to your own domain, attach it in Vercel
 * and set NEXT_PUBLIC_TRACKING_BASE_URL before printing new codes. Keep the
 * old address alive for codes already printed.
 */
const DEFAULT_TRACKING_BASE_URL = 'https://elendil-iota.vercel.app'

export function getTrackingBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_TRACKING_BASE_URL?.trim()
  if (configured) return configured.replace(/\/+$/, '')
  if (process.env.NODE_ENV === 'development') return 'http://localhost:3000'
  return DEFAULT_TRACKING_BASE_URL
}
