import { redirect } from "next/navigation"

// Campaign results live in Analytics until Meta ad accounts can be connected
export default function CampaignsPage() {
  redirect("/dashboard/analytics")
}
