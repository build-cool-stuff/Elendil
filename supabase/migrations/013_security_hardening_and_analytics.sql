-- Migration 013: Security hardening + analytics functions
-- Adds and tightens only. Deletes no rows and no tables.

-- ============================================================================
-- 1. USERS: stop direct profile writes from the browser
-- The old policy had no column limit, so any signed-in user could set
-- billing_active, stripe_customer_id, spend cap, etc. on their own row.
-- The app writes users only through the server (secret key).
-- ============================================================================
DROP POLICY IF EXISTS "Users can update own profile" ON users;

-- ============================================================================
-- 2. SCANS: only the server may insert
-- The old policy applied to every role (the secret key bypasses RLS anyway).
-- ============================================================================
DROP POLICY IF EXISTS "Service role can insert scans" ON scans;

-- ============================================================================
-- 3. VIEWS: respect the caller's RLS instead of the view owner's
-- ============================================================================
ALTER VIEW scans_with_confidence SET (security_invoker = true);
ALTER VIEW campaign_location_stats SET (security_invoker = true);
REVOKE ALL ON scans_with_confidence, campaign_location_stats FROM anon;

-- ============================================================================
-- 4. SECURITY DEFINER function: server only
-- ============================================================================
REVOKE EXECUTE ON FUNCTION get_user_period_scan_count(UUID, TIMESTAMPTZ)
  FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 5. AGGREGATES: drop the leftover unique key from migration 001
-- The trigger upserts on (.., locality_name, ..). The older key on
-- (campaign_id, date, hour, suburb, postcode) could still collide, which
-- raised an error inside the trigger and lost the scan itself.
-- ============================================================================
ALTER TABLE scan_aggregates
  DROP CONSTRAINT IF EXISTS scan_aggregates_campaign_id_date_hour_suburb_postcode_key;

-- ============================================================================
-- 6. CAMPAIGNS: only http(s) destinations
-- NOT VALID: applies to new writes, does not reject existing rows.
-- ============================================================================
ALTER TABLE campaigns DROP CONSTRAINT IF EXISTS chk_campaigns_destination_http;
ALTER TABLE campaigns ADD CONSTRAINT chk_campaigns_destination_http
  CHECK (destination_url ~* '^https?://') NOT VALID;

-- ============================================================================
-- 7. INDEXES
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_scans_campaign_scanned_at
  ON scans (campaign_id, scanned_at DESC);
-- Repeat-scan check before billing
CREATE INDEX IF NOT EXISTS idx_scans_dedupe
  ON scans (campaign_id, ip_address_hash, scanned_at DESC);

-- ============================================================================
-- 8. ANALYTICS
-- One call returns everything the analytics and map pages need.
-- p_days = 0 means all time. Server only: p_user_id is trusted input.
-- ============================================================================
CREATE OR REPLACE FUNCTION get_scan_analytics(
  p_user_id UUID,
  p_days INTEGER DEFAULT 30,
  p_campaign_id UUID DEFAULT NULL,
  p_tz TEXT DEFAULT 'Australia/Sydney'
) RETURNS JSONB AS $$
WITH bounds AS (
  SELECT
    CASE WHEN p_days > 0
      THEN ((date_trunc('day', now() AT TIME ZONE p_tz) - make_interval(days => p_days - 1)) AT TIME ZONE p_tz)
      ELSE '-infinity'::timestamptz END AS since,
    CASE WHEN p_days > 0
      THEN ((date_trunc('day', now() AT TIME ZONE p_tz) - make_interval(days => 2 * p_days - 1)) AT TIME ZONE p_tz)
      ELSE NULL END AS prev_since
),
mine AS (
  SELECT id, name, status FROM campaigns
  WHERE user_id = p_user_id AND (p_campaign_id IS NULL OR id = p_campaign_id)
),
s AS (
  SELECT sc.*, sc.scanned_at AT TIME ZONE p_tz AS local_at
  FROM scans sc JOIN mine ON mine.id = sc.campaign_id, bounds b
  WHERE sc.scanned_at >= b.since
),
prev AS (
  SELECT count(*) AS scans, count(DISTINCT sc.visitor_id) AS visitors
  FROM scans sc JOIN mine ON mine.id = sc.campaign_id, bounds b
  WHERE b.prev_since IS NOT NULL AND sc.scanned_at >= b.prev_since AND sc.scanned_at < b.since
)
SELECT jsonb_build_object(
  'totals', (SELECT jsonb_build_object(
      'scans', count(*),
      'visitors', count(DISTINCT visitor_id),
      'vpn_scans', count(*) FILTER (WHERE is_vpn OR is_proxy OR is_tor)) FROM s),
  'previous', (SELECT CASE WHEN p_days > 0
      THEN jsonb_build_object('scans', scans, 'visitors', visitors) END FROM prev),
  'by_day', COALESCE((SELECT jsonb_agg(jsonb_build_object('date', d, 'scans', c, 'visitors', v) ORDER BY d)
      FROM (SELECT local_at::date AS d, count(*) AS c, count(DISTINCT visitor_id) AS v FROM s GROUP BY 1) x), '[]'),
  'by_hour', COALESCE((SELECT jsonb_agg(jsonb_build_object('hour', h, 'scans', c) ORDER BY h)
      FROM (SELECT extract(hour FROM local_at)::int AS h, count(*) AS c FROM s GROUP BY 1) x), '[]'),
  'by_device', COALESCE((SELECT jsonb_agg(jsonb_build_object('device', d, 'scans', c) ORDER BY c DESC)
      FROM (SELECT COALESCE(device_type, 'unknown') AS d, count(*) AS c FROM s GROUP BY 1) x), '[]'),
  'by_location', COALESCE((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.scans DESC)
      FROM (
        SELECT
          replace(COALESCE(locality_name, suburb, city), '%20', ' ') AS name,
          postcode,
          max(COALESCE(state_code, state)) AS state,
          avg(latitude)::float8 AS latitude,
          avg(longitude)::float8 AS longitude,
          count(*) AS scans,
          count(DISTINCT visitor_id) AS visitors
        FROM s
        -- VPN, proxy and Tor addresses do not show where the person is
        WHERE NOT (COALESCE(is_vpn, false) OR COALESCE(is_proxy, false) OR COALESCE(is_tor, false))
          AND COALESCE(locality_name, suburb, city) IS NOT NULL
        GROUP BY 1, 2
        ORDER BY count(*) DESC
        LIMIT 500
      ) x), '[]'),
  'by_campaign', COALESCE((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.scans DESC, x.name)
      FROM (
        SELECT mine.id, mine.name, mine.status,
          count(s.id) AS scans,
          count(DISTINCT s.visitor_id) AS visitors,
          max(s.scanned_at) AS last_scan
        FROM mine LEFT JOIN s ON s.campaign_id = mine.id
        GROUP BY mine.id, mine.name, mine.status
      ) x), '[]')
);
$$ LANGUAGE SQL STABLE SET search_path = public;

REVOKE EXECUTE ON FUNCTION get_scan_analytics(UUID, INTEGER, UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION get_scan_analytics(UUID, INTEGER, UUID, TEXT) TO service_role;
