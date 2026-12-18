import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { getAdminId } from "@/lib/admin/auth"
import { MODE_COOKIE } from "@/lib/admin/mode"

/** Everyone lands here after login. The admin goes back to the mode they used last. */
export default async function DashboardIndex() {
  const mode = (await cookies()).get(MODE_COOKIE)?.value
  if (mode !== "user" && (await getAdminId())) redirect("/admin")
  redirect("/dashboard/qr-codes")
}
