"use client"

import Link from "next/link"
import { MODE_COOKIE, type Mode } from "@/lib/admin/mode"

const MODES: { mode: Mode; label: string; href: string }[] = [
  { mode: "user", label: "User", href: "/dashboard/qr-codes" },
  { mode: "admin", label: "Admin", href: "/admin" },
]

/** Flips between the customer dashboard and the admin console. Only the admin sees it. */
export function ModeSwitch({ current }: { current: Mode }) {
  return (
    <div role="group" aria-label="Mode" className="grid grid-cols-2 gap-1 rounded-xl bg-black/30 p-1">
      {MODES.map(({ mode, label, href }) => (
        <Link
          key={mode}
          href={href}
          aria-current={mode === current ? "true" : undefined}
          onClick={() => {
            document.cookie = `${MODE_COOKIE}=${mode}; path=/; max-age=31536000; samesite=lax; secure`
          }}
          className={`flex h-9 items-center justify-center rounded-lg px-4 text-sm font-medium transition-colors ${
            mode === current ? "bg-blue-600 text-white" : "text-white/80 hover:bg-white/10 hover:text-white"
          }`}
        >
          {label}
        </Link>
      ))}
    </div>
  )
}
