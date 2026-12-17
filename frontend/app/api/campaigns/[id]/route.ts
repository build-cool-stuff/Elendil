import { auth } from "@clerk/nextjs/server"
import { NextResponse } from "next/server"
import { createServerClient } from "@/lib/supabase/server"
import { ensureUserExists } from "@/lib/supabase/ensure-user"
import { updateCampaignSchema } from "@/lib/validation/campaign"

/**
 * GET /api/campaigns/[id]
 * Get a single campaign by ID
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { userId } = await auth()

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  // Ensure user exists in Supabase
  const supabaseUserId = await ensureUserExists()

  if (!supabaseUserId) {
    return NextResponse.json({ error: "Failed to sync user" }, { status: 500 })
  }

  const { id } = await params
  const supabase = createServerClient()

  // Get campaign
  const { data: campaign, error } = await supabase
    .from("campaigns")
    .select("*")
    .eq("id", id)
    .eq("user_id", supabaseUserId)
    .single()

  if (error || !campaign) {
    return NextResponse.json({ error: "Campaign not found" }, { status: 404 })
  }

  // Get scan count for this campaign
  const { count: scanCount } = await supabase
    .from("scans")
    .select("*", { count: "exact", head: true })
    .eq("campaign_id", id)

  // Get unique visitor count
  const { data: uniqueVisitors } = await supabase
    .from("scans")
    .select("visitor_id")
    .eq("campaign_id", id)

  const uniqueCount = new Set(uniqueVisitors?.map((s) => s.visitor_id)).size

  return NextResponse.json({
    campaign,
    stats: {
      total_scans: scanCount || 0,
      unique_visitors: uniqueCount,
    },
  })
}

/**
 * PATCH /api/campaigns/[id]
 * Update a campaign
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { userId } = await auth()

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  // Ensure user exists in Supabase
  const supabaseUserId = await ensureUserExists()

  if (!supabaseUserId) {
    return NextResponse.json({ error: "Failed to sync user" }, { status: 500 })
  }

  const { id } = await params
  const supabase = createServerClient()

  // Verify campaign belongs to user
  const { data: existing } = await supabase
    .from("campaigns")
    .select("id")
    .eq("id", id)
    .eq("user_id", supabaseUserId)
    .single()

  if (!existing) {
    return NextResponse.json({ error: "Campaign not found" }, { status: 404 })
  }

  const parsed = updateCampaignSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 })
  }

  // Update campaign
  const { data: campaign, error } = await supabase
    .from("campaigns")
    .update(parsed.data)
    .eq("id", id)
    .eq("user_id", supabaseUserId)
    .select()
    .single()

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ campaign })
}

/**
 * DELETE /api/campaigns/[id]
 * Permanently delete a campaign
 */
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { userId } = await auth()

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  // Ensure user exists in Supabase
  const supabaseUserId = await ensureUserExists()

  if (!supabaseUserId) {
    return NextResponse.json({ error: "Failed to sync user" }, { status: 500 })
  }

  const { id } = await params
  const supabase = createServerClient()

  // Verify campaign belongs to user before deleting
  const { data: existing } = await supabase
    .from("campaigns")
    .select("id")
    .eq("id", id)
    .eq("user_id", supabaseUserId)
    .single()

  if (!existing) {
    return NextResponse.json({ error: "Campaign not found" }, { status: 404 })
  }

  // Permanently delete the campaign
  const { error } = await supabase
    .from("campaigns")
    .delete()
    .eq("id", id)
    .eq("user_id", supabaseUserId)

  if (error) {
    console.error("Failed to delete campaign:", error)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ success: true })
}
