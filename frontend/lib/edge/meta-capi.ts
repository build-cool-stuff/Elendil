/**
 * Meta Conversions API (CAPI) client for Edge Runtime
 * Server-side event tracking for better attribution and privacy compliance
 *
 * @see https://developers.facebook.com/docs/marketing-api/conversions-api
 */

import { decrypt, hashSHA256, generateEventId, type EncryptedData } from './encryption'

/**
 * Meta CAPI event data
 */
export interface MetaCapiEvent {
  event_name: string
  event_time: number // Unix timestamp in seconds
  event_id: string // For deduplication with browser pixel
  event_source_url: string
  action_source: 'website' | 'app' | 'email' | 'phone_call' | 'chat' | 'physical_store' | 'system_generated' | 'other'
  user_data: MetaUserData
  custom_data?: Record<string, unknown>
  opt_out?: boolean
}

/**
 * Meta user data (hashed for privacy)
 * @see https://developers.facebook.com/docs/marketing-api/conversions-api/parameters/customer-information-parameters
 */
export interface MetaUserData {
  client_ip_address?: string // Unhashed, Meta will hash it
  client_user_agent?: string // Unhashed
  em?: string[] // Hashed emails
  ph?: string[] // Hashed phone numbers
  fn?: string // Hashed first name
  ln?: string // Hashed last name
  ct?: string // Hashed city
  st?: string // Hashed state
  zp?: string // Hashed postal code
  country?: string // Hashed country code
  external_id?: string[] // Hashed external IDs (visitor_id)
  fbc?: string // Facebook click ID (from _fbc cookie)
  fbp?: string // Facebook browser ID (from _fbp cookie)
}

/**
 * Meta CAPI request payload
 */
interface MetaCapiPayload {
  data: MetaCapiEvent[]
  access_token: string
  test_event_code?: string // For testing in Events Manager
}

/**
 * Graph API version for every Meta call. v26.0 is supported until at least
 * mid-2028; check https://developers.facebook.com/docs/graph-api/changelog/versions
 * and bump this before it expires.
 */
export const META_GRAPH_VERSION = 'v26.0'
const GRAPH_URL = `https://graph.facebook.com/${META_GRAPH_VERSION}`

/** What Meta said, in words an agent can act on. */
export interface MetaResult {
  ok: boolean
  /** Plain-English problem, when not ok */
  message?: string
  /** True when the token itself is the problem, so retrying will not help */
  tokenProblem?: boolean
  /** True only when Meta says the token itself is invalid (code 190) */
  invalidToken?: boolean
}

interface MetaApiError {
  message?: string
  code?: number
  error_subcode?: number
  error_user_msg?: string
}

/** Turn a Graph API error into a MetaResult. */
function explainMetaError(error: MetaApiError | undefined, pixelId: string): MetaResult {
  const code = error?.code
  if (code === 190) {
    return {
      ok: false,
      tokenProblem: true,
      invalidToken: true,
      message:
        'Meta says this token is invalid, expired or was revoked. Generate a new one in Events Manager.',
    }
  }
  if (code === 10 || (code !== undefined && code >= 200 && code < 300) || (code === 100 && error?.error_subcode === 33)) {
    return {
      ok: false,
      tokenProblem: true,
      message: `This token cannot send to Pixel ${pixelId}. Generate the token from that Pixel's Settings tab in Events Manager.`,
    }
  }
  return {
    ok: false,
    message: error?.error_user_msg || error?.message || 'Meta returned an error.',
  }
}

interface GraphBody {
  error?: MetaApiError & { fbtrace_id?: string }
  events_received?: number
  name?: string
}

async function callGraph(
  url: string,
  init: RequestInit,
  pixelId: string
): Promise<{ result: MetaResult; body: GraphBody | null }> {
  try {
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(10000) })
    const body = (await response.json().catch(() => null)) as GraphBody | null
    if (!response.ok || body?.error) {
      return { result: explainMetaError(body?.error, pixelId), body }
    }
    return { result: { ok: true }, body }
  } catch {
    return { result: { ok: false, message: 'Could not reach Meta. Try again in a minute.' }, body: null }
  }
}

async function resolveToken(params: {
  accessToken?: string
  encryptedToken?: EncryptedData
}): Promise<string | null> {
  if (params.accessToken) return params.accessToken
  if (!params.encryptedToken) return null
  try {
    return await decrypt(params.encryptedToken)
  } catch (error) {
    console.error('[Meta CAPI] Failed to decrypt access token:', error)
    return null
  }
}

/**
 * Send a Meta CAPI event. Never throws.
 * Call inside after() so the visitor does not wait for it.
 */
export async function fireMetaCapiEvent(params: {
  pixelId: string
  accessToken?: string
  encryptedToken?: EncryptedData
  event: Omit<MetaCapiEvent, 'event_time'>
  testEventCode?: string
}): Promise<MetaResult> {
  const accessToken = await resolveToken(params)
  if (!accessToken) {
    return { ok: false, message: 'No access token available' }
  }

  const payload: MetaCapiPayload = {
    data: [
      {
        ...params.event,
        event_time: Math.floor(Date.now() / 1000),
      },
    ],
    access_token: accessToken,
  }

  if (params.testEventCode) {
    payload.test_event_code = params.testEventCode
  }

  const { result, body } = await callGraph(
    `${GRAPH_URL}/${params.pixelId}/events`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    params.pixelId
  )

  if (!result.ok) {
    console.error('[Meta CAPI] Event rejected:', result.message, body?.error?.fbtrace_id ?? '')
  } else if (body?.events_received !== 1) {
    console.error('[Meta CAPI] Unexpected response:', JSON.stringify(body))
  }
  return result
}

/**
 * Check that a token can send events to a Pixel, without recording anything.
 *
 * Tokens made in Events Manager cannot read the Pixel itself, so instead we
 * send one event dated 8 days ago. Meta refuses any request holding an event
 * older than 7 days and processes none of it, but it checks the token and the
 * Pixel first: a "too old" refusal means the token works.
 */
export async function checkMetaConnection(pixelId: string, accessToken: string): Promise<MetaResult> {
  const eightDaysAgo = Math.floor(Date.now() / 1000) - 8 * 24 * 60 * 60
  const { result, body } = await callGraph(
    `${GRAPH_URL}/${pixelId}/events`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        access_token: accessToken,
        // Safety net: if Meta ever accepted the old event, it lands in Test events only
        test_event_code: 'TEST00000',
        data: [
          {
            event_name: 'ElendilConnectionCheck',
            event_time: eightDaysAgo,
            action_source: 'website',
            event_source_url: `${process.env.NEXT_PUBLIC_APP_URL || 'https://elendil.app'}/connection-check`,
            user_data: { client_user_agent: 'Elendil connection check' },
          },
        ],
      }),
    },
    pixelId
  )
  if (result.ok || result.tokenProblem) return result
  // "Event timestamp too old" (100/2804003): token and Pixel passed, nothing recorded
  const error = body?.error
  if (error?.code === 100 && error?.error_subcode === 2804003) return { ok: true }
  console.error('[Meta CAPI] Connection check unclear:', JSON.stringify(error))
  return result
}

/**
 * Send one test QRCodeScan event that shows up in Events Manager > Test Events.
 * Meta still counts test events, so this sends exactly one.
 */
export async function sendMetaTestEvent(params: {
  pixelId: string
  accessToken: string
  testEventCode: string
  sourceUrl: string
  ipAddress: string
  userAgent: string
}): Promise<MetaResult> {
  return fireMetaCapiEvent({
    pixelId: params.pixelId,
    accessToken: params.accessToken,
    testEventCode: params.testEventCode,
    event: {
      event_name: 'QRCodeScan',
      event_id: generateEventId(),
      event_source_url: params.sourceUrl,
      action_source: 'website',
      user_data: {
        client_ip_address: params.ipAddress,
        client_user_agent: params.userAgent,
      },
      custom_data: { content_type: 'qr_code', campaign_name: 'Elendil test event' },
    },
  })
}

/**
 * Build user data for Meta CAPI from scan context
 */
export async function buildMetaUserData(params: {
  ipAddress: string
  userAgent: string
  visitorId: string
  postalCode?: string | null
  state?: string | null
  country?: string | null
  fbcCookie?: string | null
  fbpCookie?: string | null
}): Promise<MetaUserData> {
  const userData: MetaUserData = {
    client_ip_address: params.ipAddress,
    client_user_agent: params.userAgent,
  }

  // Add hashed visitor ID as external_id
  if (params.visitorId) {
    const hashedVisitorId = await hashSHA256(params.visitorId.toLowerCase())
    userData.external_id = [hashedVisitorId]
  }

  // Add hashed location data if available
  if (params.postalCode) {
    userData.zp = await hashSHA256(params.postalCode.toLowerCase().replace(/\s/g, ''))
  }

  if (params.state) {
    userData.st = await hashSHA256(params.state.toLowerCase().replace(/\s/g, ''))
  }

  if (params.country) {
    userData.country = await hashSHA256(params.country.toLowerCase())
  }

  // Add Facebook cookies if present
  if (params.fbcCookie) {
    userData.fbc = params.fbcCookie
  }

  if (params.fbpCookie) {
    userData.fbp = params.fbpCookie
  }

  return userData
}

/**
 * Fire a QR Code Scan event to Meta CAPI
 */
export async function fireQRCodeScanEvent(params: {
  pixelId: string
  accessToken?: string
  encryptedToken?: EncryptedData
  eventId: string
  sourceUrl: string
  campaignId: string
  campaignName: string
  ipAddress: string
  userAgent: string
  visitorId: string
  postalCode?: string | null
  state?: string | null
  fbcCookie?: string | null
  fbpCookie?: string | null
  testEventCode?: string
  /** Called when Meta refuses the token, so the agent can be told */
  onTokenProblem?: (message: string) => Promise<void>
}): Promise<void> {
  const userData = await buildMetaUserData({
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
    visitorId: params.visitorId,
    postalCode: params.postalCode,
    state: params.state,
    country: 'au', // Default to Australia
    fbcCookie: params.fbcCookie,
    fbpCookie: params.fbpCookie,
  })

  const result = await fireMetaCapiEvent({
    pixelId: params.pixelId,
    accessToken: params.accessToken,
    encryptedToken: params.encryptedToken,
    testEventCode: params.testEventCode,
    event: {
      event_name: 'QRCodeScan',
      event_id: params.eventId,
      event_source_url: params.sourceUrl,
      action_source: 'website',
      user_data: userData,
      custom_data: {
        campaign_id: params.campaignId,
        campaign_name: params.campaignName,
        content_type: 'qr_code',
      },
    },
  })

  if (result.tokenProblem && result.message && params.onTokenProblem) {
    await params.onTokenProblem(result.message).catch(() => {})
  }
}

/**
 * Fire a PageView event (standard Meta event)
 */
export async function firePageViewEvent(params: {
  pixelId: string
  accessToken?: string
  encryptedToken?: EncryptedData
  eventId: string
  sourceUrl: string
  ipAddress: string
  userAgent: string
  visitorId: string
  fbcCookie?: string | null
  fbpCookie?: string | null
}): Promise<void> {
  const userData = await buildMetaUserData({
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
    visitorId: params.visitorId,
    fbcCookie: params.fbcCookie,
    fbpCookie: params.fbpCookie,
  })

  await fireMetaCapiEvent({
    pixelId: params.pixelId,
    accessToken: params.accessToken,
    encryptedToken: params.encryptedToken,
    event: {
      event_name: 'PageView',
      event_id: params.eventId,
      event_source_url: params.sourceUrl,
      action_source: 'website',
      user_data: userData,
    },
  })
}

/**
 * Extract Facebook cookies from cookie header
 */
export function extractFacebookCookies(cookieHeader: string): {
  fbc: string | null
  fbp: string | null
} {
  const cookies: Record<string, string> = {}

  if (cookieHeader) {
    cookieHeader.split(';').forEach((cookie) => {
      const [name, ...valueParts] = cookie.split('=')
      if (name) {
        cookies[name.trim()] = valueParts.join('=').trim()
      }
    })
  }

  return {
    fbc: cookies['_fbc'] || null,
    fbp: cookies['_fbp'] || null,
  }
}
