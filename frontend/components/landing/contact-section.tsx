"use client"

import Link from "next/link"
import { useReveal } from "@/hooks/use-reveal"
import { MagneticButton } from "@/components/magnetic-button"
import { PUBLIC_CONTACT_EMAIL } from "@/lib/contact"

export function ContactSection() {
  const { ref, isVisible } = useReveal(0.3)

  return (
    <section
      ref={ref}
      className="flex h-screen w-screen shrink-0 snap-start flex-col px-6 pb-8 pt-24 md:px-12 lg:px-16"
    >
      <div
        className={`mx-auto flex w-full max-w-7xl flex-1 flex-col justify-center transition-all duration-700 ${
          isVisible ? "translate-y-0 opacity-100" : "translate-y-12 opacity-0"
        }`}
      >
        <h2 className="mb-6 font-sans text-5xl font-light leading-[1.05] tracking-tight text-foreground md:text-7xl lg:text-8xl">
          Put a code on
          <br />
          your next sign
        </h2>
        <p className="mb-8 max-w-xl text-lg leading-relaxed text-foreground/90 md:text-xl">
          Make an account, paste your listing link and download the code.
        </p>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <MagneticButton size="lg" variant="primary" onClick={() => (window.location.href = "/signup")}>
            Create a QR code
          </MagneticButton>
          <MagneticButton size="lg" variant="secondary" onClick={() => (window.location.href = "/login")}>
            Log in
          </MagneticButton>
        </div>
      </div>

      <footer className="mx-auto flex w-full max-w-7xl flex-wrap gap-x-6 gap-y-2 text-sm text-foreground/90">
        <span>Elendil</span>
        <Link href="/privacy" className="underline underline-offset-4">
          Privacy
        </Link>
        {PUBLIC_CONTACT_EMAIL && (
          <a href={`mailto:${PUBLIC_CONTACT_EMAIL}`} className="underline underline-offset-4">
            {PUBLIC_CONTACT_EMAIL}
          </a>
        )}
      </footer>
    </section>
  )
}
