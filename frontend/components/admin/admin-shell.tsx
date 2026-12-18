"use client"

import { useClerk } from "@clerk/nextjs"
import {
  ArrowLeft,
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
      main={main}
      secondary={[
        { icon: ArrowLeft, label: "My dashboard", href: "/dashboard?from=user" },
        { icon: LogOut, label: "Log out", onSelect: () => signOut({ redirectUrl: "/" }) },
      ]}
    >
      {children}
    </AppShell>
  )
}
