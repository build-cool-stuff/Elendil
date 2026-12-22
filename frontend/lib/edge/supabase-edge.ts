/**
 * Edge-compatible Supabase client
 * Uses secret key for public scan recording endpoint
 */

import { createClient, SupabaseClient } from '@supabase/supabase-js'
import { isSafeHttpUrl } from '@/lib/validation/url'
import { getFreeUntil } from '@/lib/billing/free-months'

let edgeClient: SupabaseClient | null = null

/**
 * Creates an Edge-compatible Supabase client using secret key credentials.
 * This client is used for public endpoints (QR scan tracking) where user
 * authentication is not required.
 *
 * Features:
 * - No session persistence (stateless for Edge)
 * - Uses native fetch (Edge-compatible)
 * - Secret key bypasses RLS for scan insertion
 */
export function createEdgeClient(): SupabaseClient {
  if (edgeClient) {
    return edgeClient
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const secretKey = process.env.SUPABASE_SECRET_KEY

  if (!supabaseUrl || !secretKey) {
    throw new Error('Missing Supabase environment variables for Edge client: NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY')
  }

  edgeClient = createClient(supabaseUrl, secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      fetch: fetch, // Use Edge-native fetch
    },
  })

  return edgeClient
}

/**
 * Campaign data returned from Edge lookup
 */
export interface EdgeCampaignData {
  id: string
  name: string
  destination_url: string
  tracking_code: string
  slug: string | null
  cookie_duration_days: number
  bridge_enabled: boolean
  bridge_duration_ms: number
  custom_domain: string | null
  status: string
  user_id: string
  meta_pixel_id: string | null
  meta_access_token: string | null
  encrypted_access_token: string | null
  encryption_iv: string | null
  // Billing fields (piggyback on existing campaign+user join)
  billing_active: boolean
  stripe_customer_id: string | null
  // Grace period fields
  grace_period_end: string | null
  degraded_since: string | null
  // Free time for new accounts (null when it is over or was never given)
  free_until: string | null
  // Spend cap controls — determines whether cap is enforced and at what threshold
  spend_cap_enabled: boolean
  spend_cap_amount_aud: number
  // Current subscription, used to price usage and find the period start
  period_start: string | null
  flat_monthly_aud: number | null
  per_scan_aud: number | null
}

/**
 * Lookup campaign by slug or tracking code
 * Returns campaign data with Meta integration info if available
 *
 * Pixel ID priority:
 * 1. User's direct meta_pixel_id from users table (simple setup via Settings)
 * 2. Full Meta integration pixel_id (OAuth-based setup)
 */
export async function lookupCampaign(
  slugOrCode: string
): Promise<EdgeCampaignData | null> {
  // The value goes into a PostgREST filter string, so allow only code characters
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(slugOrCode)) return null

  const supabase = createEdgeClient()
  const normalizedCode = slugOrCode.toLowerCase()

  const buildBaseQuery = () =>
    supabase
      .from('campaigns')
      .select(`
        id,
        name,
        destination_url,
        tracking_code,
        slug,
        cookie_duration_days,
        bridge_enabled,
        bridge_duration_ms,
        custom_domain,
        status,
        user_id,
        users (
          meta_pixel_id,
          meta_encrypted_access_token,
          meta_encryption_iv,
          stripe_customer_id,
          billing_active,
          grace_period_end,
          degraded_since,
          free_until,
          spend_cap_enabled,
          spend_cap_amount_aud,
          billing_subscriptions (
            status,
            current_period_start,
            trial_end,
            flat_monthly_aud,
            per_scan_aud
          ),
          meta_integrations (
            pixel_id,
            access_token,
            encrypted_access_token,
            encryption_iv,
            status
          )
        )
      `)
      .eq('status', 'active')

  // First try exact match (preserves case for legacy codes)
  let { data, error } = await buildBaseQuery()
    .or(`slug.eq.${slugOrCode},tracking_code.eq.${slugOrCode}`)
    .maybeSingle()

  // Fallback to lowercase match for normalized codes
  if (!data && normalizedCode !== slugOrCode) {
    ;({ data, error } = await buildBaseQuery()
      .or(`slug.eq.${normalizedCode},tracking_code.eq.${normalizedCode}`)
      .maybeSingle())
  }

  if (error) {
    console.error('[Edge] Campaign lookup error:', error.message, { slug: slugOrCode })
    return null
  }

  if (!data) {
    console.log('[Edge] Campaign not found:', slugOrCode)
    return null
  }

  if (!isSafeHttpUrl(data.destination_url)) {
    console.error('[Edge] Blocked unsafe destination URL:', { campaign: data.id })
    return null
  }

  // Extract user data and Meta integration from nested response
  const userData = data.users as any
  const userPixelId = userData?.meta_pixel_id
  const userEncryptedToken = userData?.meta_encrypted_access_token
  const userEncryptionIv = userData?.meta_encryption_iv
  // PostgREST returns an object here because meta_integrations.user_id is unique
  const metaIntegration = Array.isArray(userData?.meta_integrations)
    ? userData.meta_integrations[0]
    : userData?.meta_integrations
  const subscription = (userData?.billing_subscriptions ?? [])
    .filter((row: any) => ['active', 'trialing', 'past_due'].includes(row.status))
    .sort((a: any, b: any) =>
      String(b.current_period_start).localeCompare(String(a.current_period_start))
    )[0]
  const isMetaActive = metaIntegration?.status === 'active'

  // Priority: user's direct pixel_id > full Meta integration pixel_id
  const effectivePixelId = userPixelId || (isMetaActive ? metaIntegration?.pixel_id : null)
  const hasUserToken = !!(userEncryptedToken && userEncryptionIv)

  return {
    id: data.id,
    name: data.name,
    destination_url: data.destination_url,
    tracking_code: data.tracking_code,
    slug: data.slug,
    cookie_duration_days: data.cookie_duration_days || 30,
    bridge_enabled: data.bridge_enabled ?? true,
    bridge_duration_ms: data.bridge_duration_ms || 800,
    custom_domain: data.custom_domain,
    status: data.status,
    user_id: data.user_id,
    meta_pixel_id: effectivePixelId,
    meta_access_token: hasUserToken ? null : (isMetaActive ? metaIntegration?.access_token : null),
    encrypted_access_token: hasUserToken ? userEncryptedToken : (isMetaActive ? metaIntegration?.encrypted_access_token : null),
    encryption_iv: hasUserToken ? userEncryptionIv : (isMetaActive ? metaIntegration?.encryption_iv : null),
    // Billing fields
    billing_active: userData?.billing_active ?? false,
    stripe_customer_id: userData?.stripe_customer_id || null,
    // Grace period fields
    grace_period_end: userData?.grace_period_end || null,
    degraded_since: userData?.degraded_since || null,
    free_until: getFreeUntil({ free_until: userData?.free_until, subscription }),
    // Spend cap controls (defaults match migration 010)
    spend_cap_enabled: userData?.spend_cap_enabled ?? true,
    spend_cap_amount_aud: Number(userData?.spend_cap_amount_aud ?? 5000),
    period_start: subscription?.current_period_start ?? null,
    flat_monthly_aud: subscription?.flat_monthly_aud ?? null,
    per_scan_aud: subscription?.per_scan_aud ?? null,
  }
}

/**
 * Lookup suburb by postcode
 */
export async function lookupSuburbByPostcode(
  postcode: string
): Promise<{ name: string; state: string } | null> {
  const supabase = createEdgeClient()

  const { data, error } = await supabase
    .from('suburbs')
    .select('name, state')
    .eq('postcode', postcode)
    .order('population', { ascending: false, nullsFirst: false })
    .limit(1)
    .single()

  if (error || !data) {
    return null
  }

  return {
    name: data.name,
    state: data.state,
  }
}

/**
 * Remember that Meta refused a user's CAPI token, so Settings can show it.
 * Never throws: scans must not depend on this (or on migration 018).
 */
export async function saveMetaTokenProblem(userId: string, message: string): Promise<void> {
  const { error } = await createEdgeClient()
    .from('users')
    .update({ meta_capi_error: message, meta_capi_error_at: new Date().toISOString() })
    .eq('id', userId)
    // At most one write an hour per user, so a broken token does not write on every scan
    .or(`meta_capi_error_at.is.null,meta_capi_error_at.lt.${new Date(Date.now() - 3600_000).toISOString()}`)
  if (error) console.error('[Edge] Could not save Meta token problem:', error.message)
}
