"use client"

import { useClerk } from "@clerk/nextjs"
import {
  CircleDollarSign,
  CreditCard,
  LayoutDashboard,
  ListTodo,
  LogOut,
  Shield,
  StickyNote,
  TicketCheck,
  Users,
} from "lucide-react"
import { AppShell, type NavItem } from "@/components/app-shell"
import { ModeSwitch } from "@/components/admin/mode-switch"

const main: NavItem[] = [
  { icon: LayoutDashboard, label: "Overview", href: "/admin", exact: true },
  { icon: Users, label: "Users", href: "/admin/users" },
  { icon: CircleDollarSign, label: "Pricing", href: "/admin/pricing" },
  { icon: TicketCheck, label: "Tickets", href: "/admin/tickets" },
  { icon: CreditCard, label: "Billing", href: "/admin/billing" },
  { icon: ListTodo, label: "Tasks", href: "/admin/tasks" },
  { icon: StickyNote, label: "Notes", href: "/admin/notes" },
]

export function AdminShell({ children }: { children: React.ReactNode }) {
  const { signOut } = useClerk()

  return (
    <AppShell
      brand={
        <span className="flex items-center gap-2 text-lg font-semibold">
          <Shield className="h-5 w-5 text-blue-300" aria-hidden />
          Admin
        </span>
      }
      modeSwitch={<ModeSwitch current="admin" />}
      main={main}
      secondary={[
        { icon: LogOut, label: "Log out", onSelect: () => signOut({ redirectUrl: "/" }) },
      ]}
    >
      {children}
    </AppShell>
  )
}
