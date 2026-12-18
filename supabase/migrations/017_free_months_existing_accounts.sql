-- Turning free months on now covers existing accounts too, from that moment.
-- Savings count from this date, not from when the account was made.
ALTER TABLE users ADD COLUMN IF NOT EXISTS free_from TIMESTAMPTZ;
UPDATE users SET free_from = created_at WHERE free_until IS NOT NULL AND free_from IS NULL;

-- New accounts: same rule as migration 016, plus free_from
CREATE OR REPLACE FUNCTION grant_free_months() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  offer price_changes%ROWTYPE;
BEGIN
  NEW.free_months := 0;
  NEW.free_from := NULL;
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
  NEW.free_from := now();
  NEW.free_until := now() + make_interval(months => offer.free_months);
  NEW.signup_price_id := offer.id;
  RETURN NEW;
END;
$$;

-- Existing accounts, when the admin saves an offer with free months. Each
-- account gets this once. Accounts with a paid plan are left out: Stripe would
-- still charge them the flat price.
CREATE OR REPLACE FUNCTION grant_free_months_to_existing() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  WITH eligible AS (
    SELECT u.id, encode(sha256(convert_to(lower(u.email), 'UTF8')), 'hex') AS email_hash
    FROM users u
    WHERE u.free_until IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM billing_subscriptions s
        WHERE s.user_id = u.id
          AND s.status IN ('active', 'trialing', 'past_due', 'unpaid', 'paused')
      )
  ),
  claimed AS (
    INSERT INTO free_month_claims (email_hash)
    SELECT email_hash FROM eligible
    ON CONFLICT DO NOTHING
    RETURNING email_hash
  )
  UPDATE users u
  SET free_months = NEW.free_months,
      free_from = now(),
      free_until = now() + make_interval(months => NEW.free_months),
      signup_price_id = NEW.id,
      free_notice_seen_at = NULL,
      -- Everything is on again, so old payment problems no longer apply
      degraded_since = NULL,
      grace_period_end = NULL
  FROM eligible e JOIN claimed c USING (email_hash)
  WHERE u.id = e.id;
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION grant_free_months_to_existing() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trigger_grant_free_months_to_existing ON price_changes;
CREATE TRIGGER trigger_grant_free_months_to_existing
  AFTER INSERT ON price_changes
  FOR EACH ROW WHEN (NEW.free_months > 0)
  EXECUTE FUNCTION grant_free_months_to_existing();
