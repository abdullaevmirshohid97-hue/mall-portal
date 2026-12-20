-- Stage 7 review fixes for analytics (2026-12-20).
-- M1: the daily distinct-term cap counted over all of a day's counter rows on
--     every new term. Terms seen on a day now live in their own small table:
--     "seen today?" is one primary-key lookup, the cap one index range count.
-- N1: bucket keys use to_char() for the day, so a session DateStyle can never
--     split one bucket into two.
CREATE TABLE "site_stat_terms" (
    "day" DATE NOT NULL,
    "term" TEXT NOT NULL,
    CONSTRAINT "site_stat_terms_pkey" PRIMARY KEY ("day", "term")
);
-- Nobody reads or writes it but site_stat_add() (the owner): RLS on, no policies.
ALTER TABLE site_stat_terms ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE site_stat_terms FROM db_app;
INSERT INTO site_stat_terms (day, term) SELECT DISTINCT day, term FROM site_stats WHERE term IS NOT NULL ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION site_stat_add(p_kind text, p_source text, p_store_slug text, p_term text)
  RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  local_t timestamp := now() AT TIME ZONE 'Asia/Tashkent';
  d date := local_t::date;
  h smallint := extract(hour FROM local_t)::smallint;
  st uuid;
  v_term text := NULL;
  k text;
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
  INSERT INTO site_stats (key, day, hour, kind, source, store_id, term, count)
  VALUES (k, d, h, p_kind, p_source, st, v_term, 1)
  ON CONFLICT (key) DO UPDATE SET count = least(site_stats.count + 1, site_stat_cap(EXCLUDED.kind));
  RETURN true;
END $$;

-- The report groups by day and kind, and by term within the period.
CREATE INDEX "site_stats_day_kind_idx" ON "site_stats"("day", "kind");

-- Retention (M3): hourly rows older than p_keep_days are deleted, with the
-- per-day term list. Run monthly (docs/DEPLOY.md); returns the rows deleted.
CREATE FUNCTION site_stats_prune(p_keep_days integer) RETURNS bigint
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  cutoff date := (now() AT TIME ZONE 'Asia/Tashkent')::date - greatest(p_keep_days, 90);
  n bigint;
BEGIN
  DELETE FROM site_stats WHERE day < cutoff;
  GET DIAGNOSTICS n = ROW_COUNT;
  DELETE FROM site_stat_terms WHERE day < cutoff;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION site_stats_prune(integer) FROM PUBLIC, db_app;
