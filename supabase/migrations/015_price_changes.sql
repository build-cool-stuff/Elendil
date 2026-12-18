-- Prices set by the admin. The newest row is the price new customers get.
-- Rows are never edited, so the table is also the price history.
CREATE TABLE IF NOT EXISTS price_changes (
  id UUID PRIMARY KEY,
  flat_monthly_aud NUMERIC(10, 2) NOT NULL CHECK (flat_monthly_aud >= 0),
  per_scan_aud NUMERIC(10, 2) NOT NULL CHECK (per_scan_aud >= 0),
  -- Null when that part of the price is zero
  stripe_flat_price_id TEXT,
  stripe_scan_price_id TEXT,
  changed_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (flat_monthly_aud > 0 OR per_scan_aud > 0)
);

CREATE INDEX IF NOT EXISTS idx_price_changes_created_at ON price_changes (created_at DESC);

-- Server key only, and it can add rows but not change or remove them
ALTER TABLE price_changes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON price_changes FROM anon, authenticated, service_role;
GRANT SELECT, INSERT ON price_changes TO service_role;

-- The price each customer signed up for. Null on subscriptions from before
-- this migration, which pay the original price.
ALTER TABLE billing_subscriptions
  ADD COLUMN IF NOT EXISTS flat_monthly_aud NUMERIC(10, 2),
  ADD COLUMN IF NOT EXISTS per_scan_aud NUMERIC(10, 2);
