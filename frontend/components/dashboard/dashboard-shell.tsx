"use client"

import { useClerk } from "@clerk/nextjs"
import {
  BarChart3,
  CreditCard,
  HelpCircle,
  LogOut,
  MapPin,
  QrCode,
  Settings,
} from "lucide-react"
import { AppShell, type NavItem } from "@/components/app-shell"
import { ModeSwitch } from "@/components/admin/mode-switch"
import { FreeMonthsNotice } from "@/components/dashboard/free-months"
import { BillingWarnings } from "@/components/dashboard/billing-warnings"

const main: NavItem[] = [
  { icon: QrCode, label: "QR codes", href: "/dashboard/qr-codes" },
  { icon: BarChart3, label: "Analytics", href: "/dashboard/analytics" },
  { icon: MapPin, label: "Map", href: "/dashboard/map" },
  { icon: CreditCard, label: "Billing", href: "/dashboard/billing" },
]

export function DashboardShell({
  isAdmin,
  children,
}: {
  isAdmin: boolean
  children: React.ReactNode
}) {
  const { signOut } = useClerk()

  const secondary: NavItem[] = [
    { icon: Settings, label: "Settings", href: "/dashboard/settings" },
    { icon: HelpCircle, label: "Support", href: "/dashboard/support" },
    { icon: LogOut, label: "Log out", onSelect: () => signOut({ redirectUrl: "/" }) },
  ]

  return (
    <AppShell
      brand={
        <span className="flex items-center gap-2 text-lg font-semibold">
          {/* The logo file is dark, so turn it white */}
          <img src="/logo.png" alt="" className="h-8 w-auto brightness-0 invert" />
          Elendil
        </span>
      }
      modeSwitch={isAdmin && <ModeSwitch current="user" />}
      main={main}
      secondary={secondary}
      banner={<BillingWarnings />}
    >
      {children}
      <FreeMonthsNotice />
    </AppShell>
  )
}
