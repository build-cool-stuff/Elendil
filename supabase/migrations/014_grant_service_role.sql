-- These tables were created without any grants, so the server key got
-- "permission denied" on every billing, usage, support and admin request.
-- Only the server key gets access. Browser roles (anon, authenticated) stay out.
GRANT SELECT, INSERT, UPDATE, DELETE ON
  billing_subscriptions,
  scan_usage_events,
  support_tickets,
  ticket_replies,
  admin_notes,
  admin_tasks,
  localities
TO service_role;
