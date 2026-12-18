-- Free months for new accounts.
-- The offer is part of each price change, so the price history covers it too.
ALTER TABLE price_changes
  ADD COLUMN IF NOT EXISTS free_months SMALLINT NOT NULL DEFAULT 0
    CHECK (free_months BETWEEN 0 AND 12);

-- What each account was given when it was made. Later changes to the offer do
-- not touch these. Accounts from before this migration get nothing.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS free_months SMALLINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS free_until TIMESTAMPTZ,
  -- The price they were told they would pay after the free months
  ADD COLUMN IF NOT EXISTS signup_price_id UUID REFERENCES price_changes(id),
  ADD COLUMN IF NOT EXISTS free_notice_seen_at TIMESTAMPTZ;

-- Set when a customer adds a card before the free months end. Stripe charges
-- nothing until then.
ALTER TABLE billing_subscriptions
  ADD COLUMN IF NOT EXISTS trial_end TIMESTAMPTZ;

-- Scans in the free months are counted but never sent to Stripe
ALTER TABLE scan_usage_events DROP CONSTRAINT IF EXISTS scan_usage_events_status_check;
ALTER TABLE scan_usage_events ADD CONSTRAINT scan_usage_events_status_check
  CHECK (status IN ('pending', 'sent', 'failed', 'dead_letter', 'waived'));
ALTER TABLE scan_usage_events ALTER COLUMN stripe_customer_id DROP NOT NULL;
ALTER TABLE scan_usage_events DROP CONSTRAINT IF EXISTS chk_usage_customer;
ALTER TABLE scan_usage_events ADD CONSTRAINT chk_usage_customer
  CHECK (status = 'waived' OR stripe_customer_id IS NOT NULL);

-- One free period per email, even if the account is deleted and made again.
-- Holds a hash only, never the email.
CREATE TABLE IF NOT EXISTS free_month_claims (
  email_hash TEXT PRIMARY KEY,
  claimed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE free_month_claims ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON free_month_claims FROM anon, authenticated, service_role;
GRANT SELECT ON free_month_claims TO service_role;

-- Accounts are made in two places (Clerk webhook and first page load), so the
-- rule lives here, where neither can miss it.
CREATE OR REPLACE FUNCTION grant_free_months() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  offer price_changes%ROWTYPE;
BEGIN
  NEW.free_months := 0;
  NEW.free_until := NULL;
  NEW.signup_price_id := NULL;

  SELECT * INTO offer FROM price_changes ORDER BY created_at DESC LIMIT 1;
  IF NOT FOUND OR offer.free_months = 0 THEN
    RETURN NEW;
  END IF;

  INSERT INTO free_month_claims (email_hash)
  VALUES (encode(sha256(convert_to(lower(NEW.email), 'UTF8')), 'hex'))
  ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  NEW.free_months := offer.free_months;
  NEW.free_until := now() + make_interval(months => offer.free_months);
  NEW.signup_price_id := offer.id;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION grant_free_months() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trigger_grant_free_months ON users;
CREATE TRIGGER trigger_grant_free_months
  BEFORE INSERT ON users
  FOR EACH ROW EXECUTE FUNCTION grant_free_months();
