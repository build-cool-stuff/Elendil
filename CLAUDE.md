# Elendil — QR Tracking SaaS for AU Real Estate Agents

## Stack
- Next.js 15 (App Router), React 19, TypeScript
- Tailwind CSS v4, Radix UI, dark-mode UI. Glass on landing, login and the app's nav bars only; signed-in content sits on solid cards (`.app-surface` in `globals.css`)
- Clerk auth (embedded components, JWKS → Supabase Third-Party Auth)
- Supabase PostgreSQL with RLS via `requesting_user_id()` (extracts Clerk JWT `sub`)
- Edge Runtime on Vercel for all `/go/*` tracking routes
- BigDataCloud precision geo (primary), Vercel headers (fallback)
- Meta Conversions API (CAPI) + client Pixel with event_id dedup
- AES-256-GCM encryption (Meta tokens), SHA-256 + salt (IP hashing)
- Stripe metered billing (usage-based, per-scan pricing)

## Monorepo Layout
- `frontend/` — Next.js app (all development happens here)
- `shared-components/` — Radix UI wrapper package
- `scripts/` — Utility scripts (seed-suburbs.ts)
- `supabase/migrations/` — 18 SQL migrations (001–018)

## Commands
```bash
cd frontend && npm run dev   # Dev server
npm run build                # Production build
npm run lint                 # Lint
npx tsx scripts/seed-suburbs.ts  # Seed AU suburb data
```

## Code Style
- Server Components by default; `"use client"` only for interactivity
- kebab-case component files and directories (e.g., `billing-panel.tsx`, `app-shell.tsx`)
- Validate with Zod before Server Actions / API mutations
- Use `requesting_user_id()` in all RLS policies
- Geist font family, OKLCH color tokens, dark-mode only

## Prohibitions
1. NEVER store plaintext Meta access tokens — AES-256-GCM required
2. NEVER use Node runtime for `/go/*` routes — Edge only (`export const runtime = 'edge'`)
3. NEVER block on scan recording or CAPI events — fire-and-forget (void IIFE)
4. NEVER store raw IP addresses — SHA-256 hash with `IP_HASH_SALT`
5. NEVER use heavy libs on Edge (no `ua-parser-js`) — use `lib/edge/user-agent.ts`
6. NEVER omit `meta_event_id` when firing CAPI — required for deduplication
7. NEVER omit `geo_source` or `confidence_radius_km` when recording scans
8. NEVER omit VPN/proxy/tor flags — required for analytics filtering

## Edge Runtime Rules
- Use `@supabase/supabase-js` with `persistSession: false`
- Use Web Crypto API (`crypto.subtle`) for hashing/encryption
- Target <50ms response time for redirect handler
- Fire-and-forget pattern: wrap async ops in void IIFE

## Bridge Page Flow
```
QR scan → GET /go/[slug] (Edge, <50ms)
  → Billing check (piggybacks on campaign lookup, 1 extra count query)
  → DEGRADED: 302 to destination_url (basic scan recorded, no premium features)
  → ACTIVE + bridge_enabled: 307 to /go/[slug]/bridge?eid=xxx
    → Bridge loads, fires: Meta Pixel (client) + POST /api/go/[slug]/track (CAPI + geo + scan)
    → Auto-redirect to destination_url after bridge_duration_ms (default 800)
  → ACTIVE + no bridge: fire CAPI + record scan + 302 to destination_url
```

## Key Files
- Dashboard layout: `frontend/app/dashboard/layout.tsx` (Server) → `frontend/components/dashboard/dashboard-shell.tsx` → `frontend/components/app-shell.tsx` (Client, shared with admin: sidebar, phone bottom bar, `PageHeader`)
- Dashboard pages: `frontend/app/dashboard/` (nested routes: `page.tsx` redirects to `qr-codes/`, `qr-codes/`, `billing/`, `settings/`, `support/`, `map/`, `campaigns/`)
- Dashboard error: `frontend/app/dashboard/error.tsx` (error boundary for all dashboard routes)
- QR redirect: `frontend/app/go/[slug]/route.ts` (Edge)
- Bridge page: `frontend/app/go/[slug]/bridge/page.tsx` (Client)
- Tracking endpoint: `frontend/app/api/go/[slug]/track/route.ts` (Edge)
- Dashboard components: `frontend/components/dashboard/` (dashboard-shell.tsx, billing-panel.tsx, billing-warnings.tsx, qr-code-generator.tsx, settings-panel.tsx, support-panel.tsx)
- Edge utils: `frontend/lib/edge/` (bigdatacloud, meta-capi, encryption, cookies, geo, user-agent, supabase-edge, index)
- Stripe billing: `frontend/lib/stripe/` (client.ts, billing.ts, billing-check.ts)
- Supabase clients: `frontend/lib/supabase/` (client.ts=browser+Clerk JWT, server.ts=secret key, ensure-user.ts=sync, types.ts)
- QR service: `frontend/lib/services/qr-code.service.ts`
- Auth middleware: `frontend/middleware.ts` (login check only)
- Admin panel: `frontend/app/admin/` (dashboard, users, pricing, billing, tickets, tasks, notes)
- Admin API: `frontend/app/api/admin/` (stats, users, pricing, tickets, tasks, notes)
- Admin auth: `frontend/lib/admin/auth.ts` (one hardcoded Google account; requireAdmin + checkAdminApi guards). The admin gets a User/Admin switch (`mode-switch.tsx`); its cookie only picks the landing page
- Admin shell: `frontend/components/admin/admin-shell.tsx` (sidebar + layout)

## Dashboard Routing
The dashboard uses Next.js App Router nested routes with a shared `layout.tsx`. Every tab has a unique slug:
- `/dashboard` — Redirects to `/dashboard/qr-codes`, or `/admin` for the admin in admin mode
- `/dashboard/qr-codes` — QR Code Generator
- `/dashboard/analytics` — Scans by day, hour, device, suburb and campaign
- `/dashboard/map` — Scan map (Leaflet + OpenStreetMap)
- `/dashboard/campaigns` — Redirects to analytics until Meta OAuth exists
- `/dashboard/billing` — Billing & usage panel (handles Stripe `?billing=success` callback)
- `/dashboard/settings` — Meta Pixel, CAPI token (checked with Meta on save), test event, setup guide (`meta-setup-guide.tsx`). Graph API version: `META_GRAPH_VERSION` in `lib/edge/meta-capi.ts`
- `/dashboard/support` — Support tickets with replies

The layout persists the nav bars and billing warnings across all tab navigations. Navigation uses `<Link>` with `usePathname()` for active state.

## Routes
- **Public:** `/`, `/login`, `/signup`, `/go/[slug]`, `/go/[slug]/bridge`, `/privacy`, `/q/[code]` (old links, redirected to `/go`)
- **Protected:** `/dashboard/*`, `/admin/*`, `/api/campaigns`, `/api/campaigns/[id]`, `/api/user/settings`, `/api/billing/*`, `/api/analytics`, `/api/support/tickets`, `/api/admin/*`
- **Billing API:** `/api/billing/setup` (checkout session), `/api/billing/portal` (Stripe customer portal), `/api/billing/status` (comprehensive billing status), `/api/billing/spend-cap` (GET/PATCH spend cap settings)
- **Webhooks:** `/api/webhooks/clerk` (Svix-verified user sync), `/api/webhooks/stripe` (signature-verified billing events)
- **Internal:** `/api/billing/emit-usage` (API key, Node-only Stripe meter emission)
- **Cron:** `/api/cron/retry-usage` (retry failed meter events, every 5 min), `/api/cron/enforce-grace` (degrade users after grace expiry, every 5 min)

## Billing Architecture

### Pricing Model
Never hardcode a price. The admin sets two numbers at `/admin/pricing`: a flat monthly price and a price per scan.
- Each save makes new Stripe prices and adds a row to `price_changes`. The newest row is the price on offer. Rows are never edited, so the table is the history.
- With no rows, the original price applies: $20 AUD per unique scan (`STRIPE_PRICE_ID`). That price must stay in Stripe, because new scan prices reuse its meter.
- Customers keep the price they signed up for. It is copied to `billing_subscriptions.flat_monthly_aud` and `per_scan_aud`.
- Maths and wording: `frontend/lib/billing/pricing.ts`. Stripe and database: `frontend/lib/stripe/pricing.ts`.
- **Free months:** `price_changes.free_months` (0 = off). Database triggers give them once per email, with no card: to new accounts when made, and to existing accounts without a live subscription when the admin saves an offer. `users.free_from` is the start, `free_until` the end; `signup_price_id` holds the price they were shown.
  - While free (`getFreeUntil()` in `frontend/lib/billing/free-months.ts`): all features on, no cap, and scans are saved as `waived` usage events that never go to Stripe. Leave `waived` out of any billing count.
  - Card added early: Stripe `trial_end` holds the first charge until the free months end. No card: they drop to basic at the end and are never charged.
  - The popup and Billing card are in `frontend/components/dashboard/free-months.tsx`.
- A unique scan is the first scan per device per campaign (`is_first_scan` cookie tracking)
- **Configurable monthly spend cap** — per-user, default $5,000 AUD (toggle on/off + adjustable amount via dashboard)
- The spend cap covers scan charges only, never the flat price
- **Billing cycle:** Monthly. Flat price in advance, scans in arrears

### Stripe Integration
- **Metered billing** via Stripe Billing Meter API (`stripe.billing.meterEvents.create()`)
- **Checkout:** `/api/billing/setup` creates a Stripe Checkout session (`mode: 'subscription'`)
- **Self-service:** `/api/billing/portal` redirects to Stripe Customer Portal (invoices, payment method, cancellation)
- **Webhook events handled:** `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`

### Write-Ahead Meter Events (Reliability Pattern)
1. Scan recorded with `is_first_scan: true` → insert row to `scan_usage_events` table (status: `pending`)
2. Fire-and-forget call to `/api/billing/emit-usage` (Node runtime, not Edge)
3. Emit-usage endpoint calls Stripe meter API, marks event `sent` or `failed`
4. Idempotency key: `scan_${eventId}` (unique constraint prevents duplicate charges)
5. Failed events retried by `/api/cron/retry-usage` every 5 minutes (max 5 retries)
6. After 5 failures → marked `dead_letter` (no more retries, logged for investigation)

### Grace Period & Degradation Flow
```
invoice.payment_failed webhook
  → Set grace_period_end = now + 24 hours (only if not already set)
  → Premium features continue during grace period

/api/cron/enforce-grace (every 5 min)
  → Find users where grace_period_end <= now AND degraded_since IS NULL
  → Set billing_active = false, degraded_since = now

invoice.paid webhook
  → Clear grace_period_end, clear degraded_since
  → Set billing_active = true (full recovery)

customer.subscription.deleted webhook
  → No grace period — immediate degradation
  → Set billing_active = false, degraded_since = now
```

### Degradation Triggers
1. **Spend cap reached:** `spend_cap_enabled && scan charges >= spend_cap_amount_aud` (per-user, default $5,000 AUD) — resets next billing period
2. **Payment failed + grace expired:** 24-hour grace, then degraded by cron
3. **Subscription canceled:** Immediate degradation (no grace for voluntary cancel)

### Premium vs Degraded Feature Matrix
| Feature | Premium | Degraded |
|---------|---------|----------|
| QR redirect to destination | Yes | Yes (never breaks) |
| Basic scan recording | Yes | Yes (device + Vercel geo) |
| Bridge page | Yes | No (direct 302 redirect) |
| Meta Pixel (client) | Yes | No |
| Meta CAPI (server) | Yes | No |
| BigDataCloud precision geo | Yes | No (Vercel headers fallback) |
| Suburb lookup | Yes | No |
| Billing meter emission | Yes | No |

### Billing-Related Database Schema
**Users table columns** (added by migrations 007, 009):
- `stripe_customer_id` — Stripe customer ID
- `billing_active` — Subscription is active/trialing (boolean, default false)
- `grace_period_end` — When 24-hour grace period expires
- `degraded_since` — When degradation started (used for missed leads counting)
- `spend_cap_enabled` — Whether the spend cap is enforced (boolean, default true)
- `spend_cap_amount_aud` — Dollar threshold for cap (numeric, default 5000, min 100)

**billing_subscriptions table:** Tracks Stripe subscription lifecycle (status, period dates, cancellation)

**scan_usage_events table:** Write-ahead queue for meter events (pending → sent/failed → dead_letter)

### Missed Leads Tracking
When degraded, the dashboard shows "X leads missed since [date]" — counts `is_first_scan = true` scans since `degraded_since` timestamp. Warns users about lost Meta Pixel events and precision geo data.

### Billing Check in Edge Runtime
`checkBillingFromCampaign()` in `lib/stripe/billing-check.ts` runs on every QR scan when spend_cap_enabled is true:
- Piggybacks on campaign lookup (user billing + spend cap fields included)
- Two extra queries: campaign IDs + scan count for current billing period
- When spend_cap_enabled is false, skips the count queries entirely (zero performance overhead)
- **Fail-open policy:** If count query fails, returns `degraded: false` (allow premium features)

### First Scan Deduplication (Cookie-Based)
- `elendil_vid` cookie — Visitor UUID (persistent across campaigns)
- `elendil_campaigns` cookie — Set of campaign IDs visited
- First visit from device → `is_first_scan: true` (billable)
- Repeat visit within cookie expiry → `is_first_scan: false` (free)
- Cookie expires → next visit is billable again

## SQL Migrations
1. `001_qr_tracking_schema.sql` — Core schema (users, campaigns, scans tables + RLS)
2. `002_edge_enhancements.sql` — Edge runtime optimizations
3. `003_bigdatacloud_precision_geo.sql` — Precision geo columns
4. `004_user_meta_pixel_id.sql` — Meta Pixel ID on users
5. `005_tracking_base_url.sql` — Base URL tracking
6. `006_user_meta_capi_token.sql` — Encrypted Meta CAPI token storage
7. `007_stripe_billing.sql` — Billing infrastructure (billing_subscriptions, scan_usage_events, user billing columns)
8. `008_remove_scan_cap.sql` — Removed per-user scan limits
9. `009_billing_grace_period.sql` — Grace period + degradation tracking columns
10. `010_admin_panel.sql` — Admin panel tables (support_tickets, ticket_replies, admin_notes, admin_tasks)
11. `011_spend_cap_controls.sql` — Per-user spend cap on/off toggle + adjustable amount

12. `012` — RLS on suburbs
13. `013_security_hardening_and_analytics.sql` — Policy and view lockdown, `get_scan_analytics()`
14. `014_grant_service_role.sql` — Server key access to billing, support and admin tables
15. `015_price_changes.sql` — Price history and per-subscription price
16. `016_free_months.sql` — Free months for new accounts (trigger on `users`), `waived` usage events
17. `017_free_months_existing_accounts.sql` — Offer also covers existing accounts (trigger on `price_changes`)
18. `018_meta_capi_status.sql` — `users.meta_capi_error`: last time Meta refused the CAPI token, shown in Settings

New tables may get no grants by default. Every migration that creates a table must `GRANT` to `service_role`.

## Env Vars
See `frontend/.env.example` for the full list.
```
NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY, CLERK_SECRET_KEY, CLERK_WEBHOOK_SECRET
ENCRYPTION_KEY (32-byte base64), IP_HASH_SALT
BIGDATACLOUD_API_KEY
NEXT_PUBLIC_APP_URL
STRIPE_SECRET_KEY, STRIPE_PUBLISHABLE_KEY, STRIPE_WEBHOOK_SECRET
STRIPE_PRICE_ID, STRIPE_METER_EVENT_NAME
CRON_SECRET, INTERNAL_API_KEY
```

## What's Built
QR gen + campaign CRUD, Edge redirect + bridge, BigDataCloud geo, Meta CAPI, Clerk auth + Supabase sync, cookie tracking, dashboard with filters + billing panel + billing warnings, landing page with WebGL shaders, Stripe billing (flat + per-scan price set by the admin, configurable spend cap with on/off toggle, 24h grace period, write-ahead meter events with retry queue, missed leads tracking, spend cap enforced at Edge redirect level), admin panel (users, billing, tickets, tasks, notes)

## Not Yet Built
Meta OAuth flow, campaign attribution/ROI, custom domains, A/B testing

## Allowed Tools (no confirmation needed)
Claude is explicitly allowed to do all of the following without asking for permission:

### File Operations
- Read, edit, and create any file in the repo
- Search the codebase (glob, grep)

### Shell Commands
- `npm install`, `npm run dev`, `npm run build`, `npm run lint`
- `npx tsc --noEmit` (type checking)
- `npx tsx` (running scripts)
- All git commands: `git status`, `git diff`, `git log`, `git add`, `git commit`, `git push`, `git checkout`, `git branch`

### Web Access
- Use WebFetch and WebSearch freely — no confirmation needed
- Fetch documentation, API references, npm packages, Stack Overflow, GitHub issues, etc.
- Search the web for current best practices, library docs, or error solutions
- Proactively research when encountering unfamiliar APIs, libraries, or error messages

### Git Workflow
After making code changes, always commit and push to GitHub by default:
1. Stage the changed files (specific files, not `git add -A`)
2. Write a short, clear commit message describing the change
3. Push to the current branch on GitHub

### Multi-Agent Teams
When spawning multiple review/research agents, ALWAYS run them in parallel (single message with multiple Agent tool calls). Never run agents sequentially when they have no dependencies on each other.
