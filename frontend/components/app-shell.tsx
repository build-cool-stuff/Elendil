"use client"

import { useState, type ReactNode } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Drawer } from "vaul"
import { MoreHorizontal, type LucideIcon } from "lucide-react"

export interface NavItem {
  icon: LucideIcon
  label: string
  /** A link, or an action such as logging out */
  href?: string
  onSelect?: () => void
  /** Only active on the exact path, for index pages like /admin */
  exact?: boolean
}

interface AppShellProps {
  brand: ReactNode
  /** Sits under the logo on desktop and beside it on phones */
  modeSwitch?: ReactNode
  /** Everyday pages. The first four sit in the bottom bar on phones. */
  main: NavItem[]
  /** Less used pages. On phones they sit behind "More". */
  secondary: NavItem[]
  banner?: ReactNode
  children: ReactNode
}

const TAB_COUNT = 4

/**
 * Frame for every signed-in page: sidebar on desktop, bottom bar on phones.
 * Only these bars are glass. Page content sits on solid cards (see .app-surface
 * in globals.css) so text stays easy to read.
 */
export function AppShell({ brand, modeSwitch, main, secondary, banner, children }: AppShellProps) {
  const pathname = usePathname()
  const [moreOpen, setMoreOpen] = useState(false)

  const isActive = (item: NavItem) =>
    !!item.href &&
    (pathname === item.href || (!item.exact && pathname.startsWith(item.href + "/")))

  const tabs = main.slice(0, TAB_COUNT)
  const more = [...main.slice(TAB_COUNT), ...secondary]

  return (
    <div className="app-surface relative min-h-dvh text-white md:flex">
      <a
        href="#content"
        className="sr-only z-50 rounded-lg bg-blue-600 px-4 py-3 focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Skip to content
      </a>

      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 p-4 md:block">
        <div className="app-bar flex h-full flex-col overflow-y-auto rounded-2xl border p-3">
          <div className="px-3 pb-5 pt-3">{brand}</div>
          {modeSwitch && <div className="pb-4">{modeSwitch}</div>}
          <nav aria-label="Main" className="flex flex-1 flex-col gap-1">
            {main.map((item) => (
              <NavRow key={item.label} item={item} active={isActive(item)} />
            ))}
            <div className="mt-auto flex flex-col gap-1 border-t border-white/10 pt-3">
              {secondary.map((item) => (
                <NavRow key={item.label} item={item} active={isActive(item)} />
              ))}
            </div>
          </nav>
        </div>
      </aside>

      <header className="app-bar sticky top-0 z-30 flex h-14 items-center justify-between border-b px-4 md:hidden">
        {brand}
        {modeSwitch}
      </header>

      <main
        id="content"
        tabIndex={-1}
        className="min-w-0 flex-1 px-4 pb-28 pt-5 outline-none md:px-6 md:pb-10 md:pt-8"
      >
        <div className="mx-auto max-w-6xl">
          {banner}
          {children}
        </div>
      </main>

      <nav
        aria-label="Main"
        className="app-bar fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {tabs.map((item) => (
          <Link
            key={item.label}
            href={item.href!}
            aria-current={isActive(item) ? "page" : undefined}
            className={tabClass(isActive(item))}
          >
            <item.icon className="h-5 w-5" aria-hidden />
            {item.label}
          </Link>
        ))}
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          onClick={() => setMoreOpen(true)}
          className={tabClass(more.some(isActive))}
        >
          <MoreHorizontal className="h-5 w-5" aria-hidden />
          More
        </button>
      </nav>

      <Drawer.Root open={moreOpen} onOpenChange={setMoreOpen}>
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-40 bg-black/60 md:hidden" />
          <Drawer.Content
            aria-describedby={undefined}
            className="app-bar fixed inset-x-0 bottom-0 z-50 rounded-t-2xl border-t p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] text-white outline-none md:hidden"
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/30" aria-hidden />
            <Drawer.Title className="px-3 pb-2 text-sm text-white/75">More</Drawer.Title>
            <nav aria-label="More" className="flex flex-col gap-1">
              {more.map((item) => (
                <NavRow
                  key={item.label}
                  item={item}
                  active={isActive(item)}
                  onNavigate={() => setMoreOpen(false)}
                />
              ))}
            </nav>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    </div>
  )
}

const tabClass = (active: boolean) =>
  `flex h-16 flex-col items-center justify-center gap-1 text-xs font-medium ${
    active ? "text-white" : "text-white/70"
  } ${active ? "shadow-[inset_0_2px_0_var(--app-accent)]" : ""}`

function NavRow({
  item,
  active,
  onNavigate,
}: {
  item: NavItem
  active: boolean
  onNavigate?: () => void
}) {
  const className = `flex h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors ${
    active ? "bg-white/15 text-white" : "text-white/80 hover:bg-white/10 hover:text-white"
  }`
  const content = (
    <>
      <item.icon className="h-5 w-5 shrink-0" aria-hidden />
      {item.label}
    </>
  )

  if (item.href) {
    return (
      <Link
        href={item.href}
        onClick={onNavigate}
        aria-current={active ? "page" : undefined}
        className={className}
      >
        {content}
      </Link>
    )
  }
  return (
    <button
      type="button"
      onClick={() => {
        onNavigate?.()
        item.onSelect?.()
      }}
      className={className}
    >
      {content}
    </button>
  )
}

/** Title row at the top of every signed-in page */
export function PageHeader({
  title,
  description,
  children,
}: {
  title: string
  description?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight text-white md:text-3xl">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-white/75">{description}</p>}
      </div>
      {children}
    </div>
  )
}
