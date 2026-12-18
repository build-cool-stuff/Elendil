import { DashboardShell } from "@/components/dashboard/dashboard-shell"
import { getAdminId } from "@/lib/admin/auth"

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  // Only decides whether to show the mode switch, so a Clerk hiccup must not break the page
  const isAdmin = !!(await getAdminId().catch(() => null))
  return <DashboardShell isAdmin={isAdmin}>{children}</DashboardShell>
}
