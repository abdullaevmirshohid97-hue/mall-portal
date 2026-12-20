-- Site and bot analytics (Stage 7 A; PRD F12, F28).
-- Counters per Tashkent hour, like screen_stats: no row per visitor, no IP,
-- no user agent, no user id. What a row says: "in this hour, from this
-- source, this many <kind> (for this store / this search term)".
--   page_view         a site page was opened
--   search            a store search with results (term)
--   search_empty      a store search with no result (term): what people miss
--   store_view        a store page (site) or store card (bot)
--   promo_view        a promotion page (site) or the promotions list (bot)
--   contact_phone     the phone link on a store page
--   contact_telegram  the store's Telegram link
--   contact_route     "Show on map" (the route to the store)
--   contact_bot       "Open in Telegram" (our bot, the store card)
-- Sources are a closed list, so a made-up ?utm_source cannot add rows:
--   direct, qr, kiosk, bot, search, instagram, telegram, facebook, maps, other
-- Nobody writes the table directly: the site beacon (/api/e) and the bot API
-- call site_stat_add(). Staff with the "analytics" section read it (the app
-- checks the section; RLS lets only mall staff read).

CREATE TABLE "site_stats" (
    "key" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "hour" SMALLINT NOT NULL,
    "kind" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "store_id" UUID,
    "term" TEXT,
    "count" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "site_stats_pkey" PRIMARY KEY ("key")
);
ALTER TABLE "site_stats" ADD CONSTRAINT "site_stats_hour" CHECK ("hour" BETWEEN 0 AND 23);
ALTER TABLE "site_stats" ADD CONSTRAINT "site_stats_kind" CHECK ("kind" IN (
  'page_view', 'search', 'search_empty', 'store_view', 'promo_view',
  'contact_phone', 'contact_telegram', 'contact_route', 'contact_bot'));
ALTER TABLE "site_stats" ADD CONSTRAINT "site_stats_source" CHECK ("source" IN (
  'direct', 'qr', 'kiosk', 'bot', 'search', 'instagram', 'telegram', 'facebook', 'maps', 'other'));
ALTER TABLE "site_stats" ADD CONSTRAINT "site_stats_term" CHECK ("term" IS NULL OR char_length("term") BETWEEN 1 AND 40);
ALTER TABLE "site_stats" ADD CONSTRAINT "site_stats_count" CHECK ("count" >= 0);
ALTER TABLE "site_stats" ADD CONSTRAINT "site_stats_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "site_stats_day_idx" ON "site_stats"("day");
CREATE INDEX "site_stats_store_id_idx" ON "site_stats"("store_id");

ALTER TABLE site_stats ENABLE ROW LEVEL SECURITY;
CREATE POLICY site_stats_read ON site_stats FOR SELECT USING (app_is_staff());
-- No write policy: the app role cannot insert, change or delete counters itself.

-- One hour's ceiling per bucket: a script that gets past the per-address limit
-- still cannot make one store or one term look big. Page views are higher:
-- the whole site shares one bucket per source.
CREATE FUNCTION site_stat_cap(p_kind text) RETURNS integer LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p_kind = 'page_view' THEN 20000 ELSE 2000 END
$$;

-- New distinct search terms per Tashkent day. Past it a term is counted
-- without its text (term NULL = "other terms"), so random strings cannot
-- grow the table without end.
CREATE FUNCTION site_stat_term_cap() RETURNS integer LANGUAGE sql IMMUTABLE AS $$ SELECT 3000 $$;

-- One event. Returns false when nothing was counted (bad kind or source, an
-- unknown or unpublished store, a store event without a store).
CREATE FUNCTION site_stat_add(p_kind text, p_source text, p_store_slug text, p_term text)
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
    IF NOT EXISTS (SELECT 1 FROM site_stats s WHERE s.day = d AND s.term = v_term)
       AND (SELECT count(DISTINCT s.term) FROM site_stats s WHERE s.day = d AND s.term IS NOT NULL) >= site_stat_term_cap() THEN
      v_term := NULL;
    END IF;
  END IF;
  k := concat_ws('|', d, h, p_kind, p_source, coalesce(st::text, ''), coalesce(v_term, ''));
  INSERT INTO site_stats (key, day, hour, kind, source, store_id, term, count)
  VALUES (k, d, h, p_kind, p_source, st, v_term, 1)
  ON CONFLICT (key) DO UPDATE SET count = least(site_stats.count + 1, site_stat_cap(EXCLUDED.kind));
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION site_stat_add(text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION site_stat_add(text, text, text, text) TO db_app;
REVOKE ALL ON FUNCTION site_stat_cap(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION site_stat_term_cap() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION site_stat_cap(text), site_stat_term_cap() TO db_app;

-- An "analytics" section in roles (F12). The built-in analyst gets "view"
-- (it is what the role is for); other roles get "none" until the superadmin
-- grants it (ASSUMPTION, docs/decisions.md 2026-12-20).
UPDATE "roles" SET "sections" = "sections" || '{"analytics": "none"}'::jsonb WHERE NOT ("sections" ? 'analytics');
UPDATE "roles" SET "sections" = "sections" || '{"analytics": "view"}'::jsonb WHERE "system_key" = 'analyst';
