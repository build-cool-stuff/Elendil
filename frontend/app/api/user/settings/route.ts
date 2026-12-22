import { auth } from "@clerk/nextjs/server"
import { NextResponse } from "next/server"
import { z } from "zod"
import { createServerClient } from "@/lib/supabase/server"
import { ensureUserExists } from "@/lib/supabase/ensure-user"
import { encrypt, decrypt } from "@/lib/edge/encryption"
import { checkMetaConnection } from "@/lib/edge/meta-capi"
import { getCapiError, setCapiError } from "@/lib/meta/capi-status"

const patchSchema = z.object({
  meta_pixel_id: z
    .string()
    .trim()
    .regex(/^(\d{10,20})?$/, "Invalid Meta Pixel ID format. It should be a 10-20 digit number.")
    .nullish(),
  meta_access_token: z
    .string()
    .trim()
    .refine((t) => t === "" || (t.length >= 40 && t.length <= 1000 && !/\s/.test(t)), {
      message: "That does not look like a Meta access token. Copy the whole token from Events Manager.",
    })
    .nullish(),
})

type Supabase = ReturnType<typeof createServerClient>

async function getUserRow(supabase: Supabase, id: string) {
  return supabase
    .from("users")
    .select("meta_pixel_id, meta_encrypted_access_token, meta_encryption_iv, meta_encryption_version")
    .eq("id", id)
    .single()
}

async function getAuthedUser() {
  const { userId } = await auth()
  if (!userId) return { response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) }
  const supabaseUserId = await ensureUserExists()
  if (!supabaseUserId) return { response: NextResponse.json({ error: "Failed to sync user" }, { status: 500 }) }
  return { supabaseUserId }
}

/**
 * GET /api/user/settings
 * Meta Pixel ID, whether a CAPI token is saved, and Meta's last refusal.
 */
export async function GET() {
  const authed = await getAuthedUser()
  if (!authed.supabaseUserId) return authed.response

  const supabase = createServerClient()
  const { data: user, error } = await getUserRow(supabase, authed.supabaseUserId)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({
    meta_pixel_id: user?.meta_pixel_id || null,
    meta_access_token_set: !!(user?.meta_encrypted_access_token && user?.meta_encryption_iv),
    ...(await getCapiError(supabase, authed.supabaseUserId)),
  })
}

/**
 * PATCH /api/user/settings
 * Saves the Pixel ID and/or CAPI token. A new token is checked with Meta first.
 */
export async function PATCH(request: Request) {
  const authed = await getAuthedUser()
  if (!authed.supabaseUserId) return authed.response
  const supabaseUserId = authed.supabaseUserId

  const parsed = patchSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid request" }, { status: 400 })
  }
  const body = parsed.data

  const supabase = createServerClient()
  const { data: current, error: currentError } = await getUserRow(supabase, supabaseUserId)
  if (currentError) return NextResponse.json({ error: currentError.message }, { status: 500 })

  const updateData: Record<string, unknown> = { updated_at: new Date().toISOString() }
  let warning: string | null = null
  let connected = false
  let tokenChanged = false

  if (body.meta_pixel_id !== undefined) {
    updateData.meta_pixel_id = body.meta_pixel_id || null
  }
  const pixelId =
    body.meta_pixel_id !== undefined ? body.meta_pixel_id || null : current?.meta_pixel_id || null

  if (body.meta_access_token !== undefined) {
    if (!body.meta_access_token) {
      updateData.meta_encrypted_access_token = null
      updateData.meta_encryption_iv = null
      updateData.meta_encryption_version = null
    } else {
      if (!pixelId) {
        return NextResponse.json({ error: "Save your Pixel ID first. The token only works with a Pixel." }, { status: 400 })
      }

      const check = await checkMetaConnection(pixelId, body.meta_access_token)
      if (check.invalidToken) {
        return NextResponse.json({ error: check.message }, { status: 400 })
      }
      if (check.ok) connected = true
      else warning = `Saved, but Meta did not confirm it: ${check.message} Send a test event below to be sure.`

      try {
        const encrypted = await encrypt(body.meta_access_token)
        updateData.meta_encrypted_access_token = encrypted.ciphertext
        updateData.meta_encryption_iv = encrypted.iv
        updateData.meta_encryption_version = encrypted.version
        tokenChanged = true
      } catch (error) {
        console.error("[user/settings] Failed to encrypt Meta CAPI token:", error)
        return NextResponse.json(
          { error: "Could not save the token. Please try again, or contact support if it keeps happening." },
          { status: 500 }
        )
      }
    }
  } else if (
    body.meta_pixel_id &&
    body.meta_pixel_id !== current?.meta_pixel_id &&
    current?.meta_encrypted_access_token &&
    current?.meta_encryption_iv
  ) {
    // New Pixel, old token: make sure they still go together
    try {
      const token = await decrypt({
        ciphertext: current.meta_encrypted_access_token,
        iv: current.meta_encryption_iv,
        version: current.meta_encryption_version ?? 1,
      })
      const check = await checkMetaConnection(body.meta_pixel_id, token)
      if (check.tokenProblem) {
        warning = `Pixel saved, but your Conversions API token may not work with it: ${check.message}`
      }
    } catch {
      // Could not check; the Pixel still saves
    }
  }

  if (Object.keys(updateData).length === 1) {
    return NextResponse.json({ error: "No valid settings to update" }, { status: 400 })
  }

  const { data: user, error } = await supabase
    .from("users")
    .update(updateData)
    .eq("id", supabaseUserId)
    .select("meta_pixel_id, meta_encrypted_access_token, meta_encryption_iv")
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  if (tokenChanged || body.meta_access_token === "" || body.meta_access_token === null) {
    await setCapiError(supabase, supabaseUserId, null)
  }

  return NextResponse.json({
    meta_pixel_id: user?.meta_pixel_id || null,
    meta_access_token_set: !!(user?.meta_encrypted_access_token && user?.meta_encryption_iv),
    ...(await getCapiError(supabase, supabaseUserId)),
    warning,
    message: connected
      ? `Meta accepted this token for Pixel ${pixelId}`
      : updateData.meta_pixel_id
        ? "Meta Pixel ID saved successfully"
        : "Settings saved successfully",
  })
}
