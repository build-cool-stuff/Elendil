import { auth } from "@clerk/nextjs/server"
import { NextResponse } from "next/server"
import { z } from "zod"
import { createServerClient } from "@/lib/supabase/server"
import { ensureUserExists } from "@/lib/supabase/ensure-user"
import { decrypt } from "@/lib/edge/encryption"
import { sendMetaTestEvent } from "@/lib/edge/meta-capi"
import { extractClientIP } from "@/lib/edge/geo"
import { setCapiError } from "@/lib/meta/capi-status"

const bodySchema = z.object({
  test_event_code: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9]{4,32}$/, "Copy the test code from Events Manager > Test Events, e.g. TEST12345."),
})

/**
 * POST /api/user/settings/meta-test
 * Sends one QRCodeScan event with the agent's Test Events code, using their
 * saved Pixel ID and token, and reports what Meta said.
 */
export async function POST(request: Request) {
  const { userId } = await auth()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const supabaseUserId = await ensureUserExists()
  if (!supabaseUserId) return NextResponse.json({ error: "Failed to sync user" }, { status: 500 })

  const parsed = bodySchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid request" }, { status: 400 })
  }

  const supabase = createServerClient()
  const { data: user, error } = await supabase
    .from("users")
    .select("meta_pixel_id, meta_encrypted_access_token, meta_encryption_iv")
    .eq("id", supabaseUserId)
    .single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  if (!user?.meta_pixel_id || !user.meta_encrypted_access_token || !user.meta_encryption_iv) {
    return NextResponse.json({ error: "Save your Pixel ID and token first." }, { status: 400 })
  }

  let accessToken: string
  try {
    accessToken = await decrypt({
      ciphertext: user.meta_encrypted_access_token,
      iv: user.meta_encryption_iv,
      version: 1,
    })
  } catch {
    return NextResponse.json({ error: "Could not read your saved token. Paste it again." }, { status: 500 })
  }

  const result = await sendMetaTestEvent({
    pixelId: user.meta_pixel_id,
    accessToken,
    testEventCode: parsed.data.test_event_code,
    sourceUrl: new URL("/dashboard/settings", request.url).toString(),
    ipAddress: extractClientIP(request.headers),
    userAgent: request.headers.get("user-agent") || "Elendil test",
  })

  if (!result.ok) {
    if (result.tokenProblem && result.message) await setCapiError(supabase, supabaseUserId, result.message)
    return NextResponse.json({ error: result.message }, { status: 502 })
  }

  await setCapiError(supabase, supabaseUserId, null)
  return NextResponse.json({
    message: "Meta received the test event. It should appear in Test Events within a minute.",
  })
}
