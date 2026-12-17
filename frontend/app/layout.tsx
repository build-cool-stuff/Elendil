import type React from "react"
import type { Metadata } from "next"
import { Figtree } from "next/font/google"
import { ClerkProvider } from "@clerk/nextjs"
import { Analytics } from "@vercel/analytics/next"
import { Toaster } from "sonner"
import "./globals.css"

const figtree = Figtree({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-figtree",
})

export const metadata: Metadata = {
  metadataBase: new URL("https://elendil-iota.vercel.app"),
  title: { default: "Elendil: QR code tracking for real estate agents", template: "%s | Elendil" },
  description:
    "Make QR codes for signboards, flyers and letterbox drops. See how many people scan each one, when, and from which area.",
  openGraph: { siteName: "Elendil", locale: "en_AU", type: "website", images: ["/logo.png"] },
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <ClerkProvider signInUrl="/login" signUpUrl="/signup">
      <html lang="en-AU" className={`${figtree.variable} antialiased`}>
        <body className="font-sans">
          {children}
          <Toaster theme="dark" position="top-right" richColors />
          <Analytics />
        </body>
      </html>
    </ClerkProvider>
  )
}
