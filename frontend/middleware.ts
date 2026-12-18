import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server"

const isPublicRoute = createRouteMatcher([
  "/",                   // Landing page (public)
  "/login(.*)",          // Login page (public)
  "/signup(.*)",         // Signup page (public)
  "/api/webhooks/clerk(.*)",
  "/privacy",            // Privacy notice (public)
  "/q/(.*)",             // Old QR links, redirected to /go in next.config.ts
  "/go/(.*)",            // New QR code redirect routes (Edge, public)
  "/api/go/(.*)",        // New QR code API (Edge, public)
  "/api/webhooks/stripe(.*)",  // Stripe webhooks (signature-verified)
  "/api/cron/(.*)",      // Cron jobs (secret-protected)
  "/api/billing/emit-usage",   // Internal billing endpoint (API key-protected)
])

export default clerkMiddleware(async (auth, request) => {
  if (!isPublicRoute(request)) {
    await auth.protect()
  }
}, { signInUrl: "/login", signUpUrl: "/signup" })

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
}
