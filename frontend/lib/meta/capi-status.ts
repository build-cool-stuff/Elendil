import type { createServerClient } from "@/lib/supabase/server"

type Supabase = ReturnType<typeof createServerClient>

/**
 * Meta's last refusal of the user's CAPI token (migration 018).
 * Empty, never an error, if the migration is not applied yet.
 */
export async function getCapiError(supabase: Supabase, userId: string) {
  const { data } = await supabase
    .from("users")
    .select("meta_capi_error, meta_capi_error_at")
    .eq("id", userId)
    .single()
  const row = data as { meta_capi_error?: string | null; meta_capi_error_at?: string | null } | null
  return {
    meta_capi_error: row?.meta_capi_error ?? null,
    meta_capi_error_at: row?.meta_capi_error_at ?? null,
  }
}

export async function setCapiError(supabase: Supabase, userId: string, message: string | null) {
  await supabase
    .from("users")
    .update({ meta_capi_error: message, meta_capi_error_at: message ? new Date().toISOString() : null } as never)
    .eq("id", userId)
}
