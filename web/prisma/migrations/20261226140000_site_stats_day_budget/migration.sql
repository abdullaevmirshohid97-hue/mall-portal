-- Codex review of Stage 7 (PR #7, P1): the number of site_stats rows per day
-- had no ceiling. Each counter is capped, but the bucket key holds the hour,
-- kind, source, store and term, so a distributed caller could open about
-- 3,000 terms x 24 hours x 2 search kinds x 10 sources = 1.44 million rows a
-- day through the public /api/e, and pruning is a monthly manual task.
--
-- Now each Tashkent day may open at most site_stat_bucket_cap() new buckets
-- (counted in site_stat_days). Past it, an event that would open a NEW bucket
-- is counted in a coarse one instead: same day, hour and kind, source "other",
-- no store, no term (at most 24 x 9 such rows a day). Totals per day and kind
-- stay right; only the breakdown of the overflow is lost. Existing buckets keep
-- counting as before.
--
-- ASSUMPTION: 20,000 buckets a day. A busy real day is estimated at under
-- 10,000 (page views 240, 300 stores x a few hours x 2-3 sources, a few hundred
-- terms). The worst case is then about 20,200 rows a day, 8 million over the
-- 400 days that site_stats_prune(400) keeps. Tune after the pilot (#87).

CREATE TABLE "site_stat_days" (
    "day" DATE NOT NULL,
    "buckets" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "site_stat_days_pkey" PRIMARY KEY ("day")
);
-- Only site_stat_add() (the owner) reads or writes it: RLS on, no policies.
ALTER TABLE site_stat_days ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE site_stat_days FROM db_app;
INSERT INTO site_stat_days (day, buckets) SELECT day, count(*) FROM site_stats GROUP BY day;

CREATE FUNCTION site_stat_bucket_cap() RETURNS integer LANGUAGE sql IMMUTABLE AS $$ SELECT 20000 $$;
REVOKE ALL ON FUNCTION site_stat_bucket_cap() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION site_stat_bucket_cap() TO db_app;

CREATE OR REPLACE FUNCTION site_stat_add(p_kind text, p_source text, p_store_slug text, p_term text)
  RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  local_t timestamp := now() AT TIME ZONE 'Asia/Tashkent';
  d date := local_t::date;
  h smallint := extract(hour FROM local_t)::smallint;
  st uuid;
  v_term text := NULL;
  k text;
  taken integer := NULL;
BEGIN
  IF p_kind IS NULL OR p_kind NOT IN ('page_view', 'search', 'search_empty', 'store_view', 'promo_view',
      'contact_phone', 'contact_telegram', 'contact_route', 'contact_bot') THEN
    RETURN false;
  END IF;
  IF p_source IS NULL OR p_source NOT IN ('direct', 'qr', 'kiosk', 'bot', 'search', 'instagram', 'telegram', 'facebook', 'maps', 'other') THEN
    RETURN false;
  END IF;
  IF p_kind = 'store_view' OR p_kind LIKE 'contact_%' THEN
    IF p_store_slug IS NULL THEN RETURN false; END IF;
    SELECT id INTO st FROM stores WHERE slug = p_store_slug AND status = 'published';
    IF st IS NULL THEN RETURN false; END IF;
  END IF;
  IF p_kind IN ('search', 'search_empty') THEN
    v_term := left(nullif(btrim(lower(p_term)), ''), 40);
    IF v_term IS NULL THEN RETURN false; END IF;
    IF NOT EXISTS (SELECT 1 FROM site_stat_terms t WHERE t.day = d AND t.term = v_term) THEN
      IF (SELECT count(*) FROM site_stat_terms t WHERE t.day = d) < site_stat_term_cap() THEN
        INSERT INTO site_stat_terms (day, term) VALUES (d, v_term) ON CONFLICT DO NOTHING;
      ELSE
        v_term := NULL; -- counted as "other terms"
      END IF;
    END IF;
  END IF;
  k := concat_ws('|', to_char(d, 'YYYY-MM-DD'), h, p_kind, p_source, coalesce(st::text, ''), coalesce(v_term, ''));
  IF NOT EXISTS (SELECT 1 FROM site_stats WHERE key = k) THEN
    -- A new bucket takes one place of the day's budget (the row lock on the
    -- day keeps parallel events from passing it together).
    INSERT INTO site_stat_days AS s (day, buckets) VALUES (d, 1)
    ON CONFLICT (day) DO UPDATE SET buckets = s.buckets + 1 WHERE s.buckets < site_stat_bucket_cap()
    RETURNING s.buckets INTO taken;
    IF taken IS NULL THEN
      -- The budget is spent: count it in the coarse bucket of this hour and kind.
      st := NULL;
      v_term := NULL;
      p_source := 'other';
      k := concat_ws('|', to_char(d, 'YYYY-MM-DD'), h, p_kind, p_source, '', '');
    END IF;
  END IF;
  INSERT INTO site_stats (key, day, hour, kind, source, store_id, term, count)
  VALUES (k, d, h, p_kind, p_source, st, v_term, 1)
  ON CONFLICT (key) DO UPDATE SET count = least(site_stats.count + 1, site_stat_cap(EXCLUDED.kind));
  RETURN true;
END $$;

-- Retention also drops the old days' budget rows.
CREATE OR REPLACE FUNCTION site_stats_prune(p_keep_days integer) RETURNS bigint
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  cutoff date := (now() AT TIME ZONE 'Asia/Tashkent')::date - greatest(p_keep_days, 90);
  n bigint;
BEGIN
  DELETE FROM site_stats WHERE day < cutoff;
  GET DIAGNOSTICS n = ROW_COUNT;
  DELETE FROM site_stat_terms WHERE day < cutoff;
  DELETE FROM site_stat_days WHERE day < cutoff;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION site_stats_prune(integer) FROM PUBLIC, db_app;
