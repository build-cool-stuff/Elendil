/**
 * Precision tracking endpoint, called by the bridge page.
 *
 * Needs the signed token made by /go/[slug]. Without it anyone could post fake
 * scans here and run up a customer's bill.
 *
 * Route: POST /api/go/[slug]/track (Edge)
 */

export const runtime = 'edge'

import { NextRequest, NextResponse, after } from 'next/server'
import { z } from 'zod'
import { saveMetaTokenProblem, lookupCampaign } from '@/lib/edge/supabase-edge'
import { extractClientIP, extractGeoFromHeaders, getStateName } from '@/lib/edge/geo'
import { parseUserAgent } from '@/lib/edge/user-agent'
import { getOrCreateVisitorId, calculateCookieExpiry } from '@/lib/edge/cookies'
import { hashIPAddress } from '@/lib/edge/encryption'
import { fetchPrecisionGeo, mergeWithVercelFallback } from '@/lib/edge/bigdatacloud'
import { fireQRCodeScanEvent, extractFacebookCookies } from '@/lib/edge/meta-capi'
import { recordScan } from '@/lib/edge/record-scan'
import { verifyScanToken } from '@/lib/edge/scan-token'
import { getScanCharge, isPremiumActive } from '@/lib/stripe/billing-check'

const bodySchema = z.object({
  token: z.string().max(256),
  referrer: z.string().max(2048).nullish(),
})

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params

  const parsed = bodySchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  }

  const campaign = await lookupCampaign(slug)
  if (!campaign) {
    return NextResponse.json({ error: 'Campaign not found' }, { status: 404 })
  }

  const token = await verifyScanToken(campaign.id, parsed.data.token)
  if (!token) {
    return NextResponse.json({ error: 'Invalid or expired token' }, { status: 403 })
  }

  const headers = request.headers
  const userAgent = headers.get('user-agent') || ''
  const device = parseUserAgent(userAgent)
  if (device.is_bot) {
    return NextResponse.json({ success: true, skipped: true })
  }

  const cookieHeader = headers.get('cookie') || ''
  const { visitorId } = getOrCreateVisitorId(cookieHeader)
  const fbCookies = extractFacebookCookies(cookieHeader)
  const clientIP = extractClientIP(headers)
  const vercelGeo = extractGeoFromHeaders(headers)
  const sourceUrl = new URL(`/go/${slug}`, request.url).toString()
  // Billing can lapse between the redirect and this call
  const isPremium = await isPremiumActive(campaign)

  after(async () => {
    const geo = mergeWithVercelFallback(
      isPremium ? await fetchPrecisionGeo(clientIP) : null,
      vercelGeo
    )
    geo.state ??= getStateName(geo.state_code)

    await Promise.all([
      recordScan({
        campaign,
        eventId: token.eventId,
        visitorId,
        ipHash: await hashIPAddress(clientIP),
        geo,
        device,
        userAgent,
        referrer: parsed.data.referrer || null,
        cookieExpiresAt: calculateCookieExpiry(campaign.cookie_duration_days),
        isFirstScan: token.isFirstScan,
        charge: getScanCharge(campaign),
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
            eventId: token.eventId,
            sourceUrl,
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

  // The bridge fires the browser Pixel only with this, so fake visits cannot reach it
  return NextResponse.json({ success: true, pixel_id: isPremium ? campaign.meta_pixel_id : null })
}
