/**
 * Edge redirect handler: the entry point for every QR scan.
 *
 * - Premium + bridge: 307 to the bridge page, which sends Pixel, CAPI and geo.
 * - Premium, no bridge: record + CAPI after the response, 302 to destination.
 * - Degraded: basic record after the response, 302 to destination.
 *
 * Background work runs in after(). It never delays the redirect, and the
 * platform keeps the function alive until it finishes.
 */

export const runtime = 'edge'

import { NextRequest, NextResponse, after } from 'next/server'
import { saveMetaTokenProblem, lookupCampaign, lookupSuburbByPostcode } from '@/lib/edge/supabase-edge'
import {
  extractGeoFromHeaders,
  extractClientIP,
  getStateName,
  isValidAustralianPostcode,
} from '@/lib/edge/geo'
import { mergeWithVercelFallback } from '@/lib/edge/bigdatacloud'
import { parseUserAgent } from '@/lib/edge/user-agent'
import {
  getOrCreateVisitorId,
  hasVisitedCampaign,
  buildTrackingCookies,
  calculateCookieExpiry,
} from '@/lib/edge/cookies'
import { hashIPAddress, generateEventId } from '@/lib/edge/encryption'
import { fireQRCodeScanEvent, extractFacebookCookies } from '@/lib/edge/meta-capi'
import { recordScan } from '@/lib/edge/record-scan'
import { signScanToken } from '@/lib/edge/scan-token'
import { getScanCharge, isPremiumActive } from '@/lib/stripe/billing-check'

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params
  const campaign = await lookupCampaign(slug)

  if (!campaign) {
    return NextResponse.redirect(new URL('/', request.url))
  }

  const headers = request.headers
  const userAgent = headers.get('user-agent') || ''
  const device = parseUserAgent(userAgent)

  // Bots are redirected but never tracked or billed
  if (device.is_bot) {
    return NextResponse.redirect(campaign.destination_url, { status: 302 })
  }

  const isPremium = await isPremiumActive(campaign)

  const cookieHeader = headers.get('cookie') || ''
  const { visitorId } = getOrCreateVisitorId(cookieHeader)
  const isFirstScan = !hasVisitedCampaign(cookieHeader, campaign.id)
  const cookieExpiresAt = calculateCookieExpiry(campaign.cookie_duration_days)
  const eventId = generateEventId()

  let response: NextResponse

  if (isPremium && campaign.bridge_enabled) {
    const bridgeUrl = new URL(`/go/${slug}/bridge`, request.url)
    bridgeUrl.searchParams.set('eid', eventId)
    bridgeUrl.searchParams.set('t', await signScanToken(campaign.id, { eventId, isFirstScan }))
    response = NextResponse.redirect(bridgeUrl, { status: 307 })
  } else {
    response = NextResponse.redirect(campaign.destination_url, { status: 302 })

    const clientIP = extractClientIP(headers)
    const vercelGeo = extractGeoFromHeaders(headers)
    const referrer = headers.get('referer')
    const fbCookies = extractFacebookCookies(cookieHeader)

    after(async () => {
      const geo = mergeWithVercelFallback(null, vercelGeo)
      geo.state = getStateName(vercelGeo.countryRegion)

      if (isPremium && isValidAustralianPostcode(geo.postcode)) {
        const suburb = await lookupSuburbByPostcode(geo.postcode!)
        if (suburb) geo.locality_name = suburb.name
      }

      await Promise.all([
        recordScan({
          campaign,
          eventId,
          visitorId,
          ipHash: await hashIPAddress(clientIP),
          geo,
          device,
          userAgent,
          referrer,
          cookieExpiresAt,
          isFirstScan,
          charge: isPremium ? getScanCharge(campaign) : 'none',
        }),
        isPremium && campaign.meta_pixel_id
          ? fireQRCodeScanEvent({
              pixelId: campaign.meta_pixel_id,
              accessToken: campaign.meta_access_token || undefined,
              encryptedToken:
                campaign.encrypted_access_token && campaign.encryption_iv
                  ? {
                      ciphertext: campaign.encrypted_access_token,
                      iv: campaign.encryption_iv,
                      version: 1,
                    }
                  : undefined,
              eventId,
              sourceUrl: request.url,
              campaignId: campaign.id,
              campaignName: campaign.name,
              ipAddress: clientIP,
              userAgent,
              visitorId,
              postalCode: geo.postcode,
              state: geo.state_code,
              fbcCookie: fbCookies.fbc,
              fbpCookie: fbCookies.fbp,
              onTokenProblem: (message) => saveMetaTokenProblem(campaign.user_id, message),
            })
          : undefined,
      ])
    })
  }

  for (const cookie of buildTrackingCookies({
    visitorId,
    campaignId: campaign.id,
    eventId,
    expiresAt: cookieExpiresAt,
  })) {
    response.headers.append('Set-Cookie', cookie)
  }
  // Never let a browser or proxy cache one visitor's redirect
  response.headers.set('Cache-Control', 'no-store')

  return response
}
