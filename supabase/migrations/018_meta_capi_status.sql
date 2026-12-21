-- Migration: Remember when Meta refuses a user's Conversions API token,
-- so Settings can tell the agent instead of events silently failing.

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS meta_capi_error TEXT,
  ADD COLUMN IF NOT EXISTS meta_capi_error_at TIMESTAMPTZ;

COMMENT ON COLUMN public.users.meta_capi_error IS 'Last token refusal from Meta (plain English). Cleared when a new token is saved or a test event succeeds.';
COMMENT ON COLUMN public.users.meta_capi_error_at IS 'When Meta last refused the token.';
