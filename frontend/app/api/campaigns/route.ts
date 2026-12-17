import { auth } from "@clerk/nextjs/server"
import { NextResponse } from "next/server"
import { createServerClient } from "@/lib/supabase/server"
import { ensureUserExists } from "@/lib/supabase/ensure-user"
import { QRCodeService } from "@/lib/services/qr-code.service"
import { createCampaignSchema } from "@/lib/validation/campaign"
import { getTrackingBaseUrl } from "@/lib/tracking-url"

const qrCodeService = new QRCodeService()

/**
 * GET /api/campaigns
 * List all campaigns for the authenticated user
 */
export async function GET(request: Request) {
  const { userId } = await auth()

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  // Ensure user exists in Supabase (handles first-time users and local dev)
  const supabaseUserId = await ensureUserExists()

  if (!supabaseUserId) {
    return NextResponse.json({ error: "Failed to sync user" }, { status: 500 })
  }

  const supabase = createServerClient()

  // Parse query params for filtering
  const { searchParams } = new URL(request.url)
  const status = searchParams.get("status")
  const limit = Math.min(Math.max(parseInt(searchParams.get("limit") || "200") || 200, 1), 500)
  const offset = Math.max(parseInt(searchParams.get("offset") || "0") || 0, 0)

  // Build query
  let query = supabase
    .from("campaigns")
    .select("*", { count: "exact" })
    .eq("user_id", supabaseUserId)
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1)

  if (status) {
    query = query.eq("status", status)
  }

  const [{ data: campaigns, error, count }, { data: analytics }] = await Promise.all([
    query,
    supabase.rpc("get_scan_analytics", { p_user_id: supabaseUserId, p_days: 0 }),
  ])

  if (error) {
    console.error("[Campaigns] List failed:", error.message)
    return NextResponse.json({ error: "Failed to load campaigns" }, { status: 500 })
  }

  const stats = new Map<string, { scans: number; visitors: number }>(
    (analytics?.by_campaign ?? []).map((row: { id: string; scans: number; visitors: number }) => [row.id, row])
  )

  return NextResponse.json({
    campaigns: campaigns.map((campaign) => ({
      ...campaign,
      stats: {
        total_scans: stats.get(campaign.id)?.scans ?? 0,
        unique_visitors: stats.get(campaign.id)?.visitors ?? 0,
      },
    })),
    pagination: {
      total: count,
      limit,
      offset,
      hasMore: (count || 0) > offset + limit,
    },
  })
}

/**
 * POST /api/campaigns
 * Create a new campaign with QR code
 */
export async function POST(request: Request) {
  const { userId } = await auth()

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  // Ensure user exists in Supabase (handles first-time users and local dev)
  const supabaseUserId = await ensureUserExists()

  if (!supabaseUserId) {
    return NextResponse.json({ error: "Failed to sync user" }, { status: 500 })
  }

  const supabase = createServerClient()

  const parsed = createCampaignSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 })
  }
  const { custom_tracking_code, ...fields } = parsed.data
  const trackingBaseUrl = getTrackingBaseUrl()

  try {
    // Generate tracking code
    const trackingCode = qrCodeService.generateTrackingCode(custom_tracking_code || undefined)

    // Check if tracking code already exists
    const { data: existing } = await supabase
      .from("campaigns")
      .select("id")
      .eq("tracking_code", trackingCode)
      .maybeSingle()

    if (existing) {
      return NextResponse.json(
        { error: "Tracking code already exists. Please choose a different one." },
        { status: 409 }
      )
    }

    // Generate QR code with the determined tracking base URL
    const qrResult = await qrCodeService.generateQRCode(trackingCode, trackingBaseUrl)

    // Insert campaign
    const { data: campaign, error } = await supabase
      .from("campaigns")
      .insert({
        user_id: supabaseUserId,
        ...fields,
        tracking_code: trackingCode,
        bridge_enabled: true,
        tracking_base_url: trackingBaseUrl,
        tracking_url_source: "auto",
        qr_code_svg: qrResult.qrCodeSvg,
        qr_code_data_url: qrResult.qrCodeDataUrl,
        status: "active",
      })
      .select()
      .single()

    if (error) {
      console.error("[Campaigns] Create failed:", error.message)
      return NextResponse.json({ error: "Failed to create campaign" }, { status: 500 })
    }

    return NextResponse.json(
      {
        campaign,
        tracking_url: qrResult.trackingUrl,
      },
      { status: 201 }
    )
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create campaign"
    return NextResponse.json({ error: message }, { status: 400 })
  }
}
