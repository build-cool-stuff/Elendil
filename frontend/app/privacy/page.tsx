import type { Metadata } from "next"
import Link from "next/link"
import { PUBLIC_CONTACT_EMAIL } from "@/lib/contact"

export const metadata: Metadata = {
  title: "Privacy",
  description: "What Elendil records when you scan a QR code or make an account.",
}

const SECTIONS = [
  {
    title: "When you scan a QR code",
    items: [
      "We record the time, the campaign, your device type, browser and operating system, and the page you came from.",
      "We work out an approximate location from your internet address. We do not ask for or use your phone's GPS.",
      "We store a scrambled (hashed) version of your internet address, not the address itself.",
      "We set cookies so a second scan from the same phone is not counted as a new person. The agent chooses how long they last.",
    ],
  },
  {
    title: "Who gets scan data",
    items: [
      "The real estate agent who made the code sees scan counts, times, device types and approximate areas. They do not see your name or your internet address.",
      "If the agent has connected a Meta Pixel, Meta (Facebook and Instagram) is told that you scanned the code. That includes your internet address, browser details and Meta cookies. Meta can use it to show you ads.",
      "Your internet address is sent to BigDataCloud, which returns the approximate location.",
    ],
  },
  {
    title: "When you make an account",
    items: [
      "We store your name, email address and the campaigns you create.",
      "Clerk handles sign-in. Stripe handles payment, so we never see your card number.",
      "Supabase stores our data and Vercel runs the website. These companies may keep data outside Australia.",
      "If you got free months, we keep a coded form of your email after you delete your account, so the offer is used once.",
      "Our home page uses a Meta Pixel to measure our own ads.",
    ],
  },
]

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-zinc-950 px-6 py-16 text-zinc-200">
      <div className="mx-auto max-w-2xl">
        <Link href="/" className="text-sm underline underline-offset-4">
          Back to Elendil
        </Link>
        <h1 className="mb-4 mt-8 text-4xl font-semibold text-white">Privacy</h1>
        <p className="leading-relaxed">
          Elendil makes QR codes for real estate agents and counts the scans. This page says what we record
          and who gets it.
        </p>
        {SECTIONS.map((section) => (
          <section key={section.title} className="mt-10">
            <h2 className="mb-3 text-xl font-semibold text-white">{section.title}</h2>
            <ul className="list-disc space-y-3 pl-5 leading-relaxed">
              {section.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>
        ))}
        <section className="mt-10">
          <h2 className="mb-3 text-xl font-semibold text-white">Your choices</h2>
          <p className="leading-relaxed">
            You can clear or block cookies in your browser. Agents can delete a campaign, which also deletes
            its scans.{" "}
            {PUBLIC_CONTACT_EMAIL ? (
              <>
                To see, fix or delete your data, email{" "}
                <a href={`mailto:${PUBLIC_CONTACT_EMAIL}`} className="underline underline-offset-4">
                  {PUBLIC_CONTACT_EMAIL}
                </a>
                .
              </>
            ) : (
              "Account holders can ask to see, fix or delete their data from the Support page."
            )}
          </p>
        </section>
      </div>
    </main>
  )
}
