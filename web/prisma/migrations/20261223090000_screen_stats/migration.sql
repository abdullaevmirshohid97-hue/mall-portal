-- Screen and kiosk statistics (Stage 5 D; PRD F34, F36, F12).
-- Counters per Tashkent hour, not one row per event: a screen shows ~6 ads a
-- minute, so raw events would be ~9 000 rows per screen per day.
--   ad_shown    an ad came on a screen (ad)
--   kiosk_open  a visitor touched a kiosk (the ad that was on, if any)
--   route       a kiosk showed a route (store; the ad that opened the kiosk)
--   qr_scan     a phone scanned a kiosk's route QR (store)
-- "key" joins the bucket's parts into one unique text (the ad and store parts
-- may be empty), so a counter is one INSERT … ON CONFLICT.
-- Nobody writes the table directly: devices call screen_stat_add() (it uses
-- the device's own app.screen_id), the public scan link calls kiosk_qr_scan().
-- Staff with the "screens" section read it.

CREATE TABLE "screen_stats" (
    "key" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "hour" SMALLINT NOT NULL,
    "screen_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "ad_item_id" UUID,
    "store_id" UUID,
    "count" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "screen_stats_pkey" PRIMARY KEY ("key")
);
ALTER TABLE "screen_stats" ADD CONSTRAINT "screen_stats_hour" CHECK ("hour" BETWEEN 0 AND 23);
ALTER TABLE "screen_stats" ADD CONSTRAINT "screen_stats_kind" CHECK ("kind" IN ('ad_shown', 'kiosk_open', 'route', 'qr_scan'));
ALTER TABLE "screen_stats" ADD CONSTRAINT "screen_stats_count" CHECK ("count" >= 0);
-- Deleting a screen, an ad or a store deletes its counters (the key holds their ids).
ALTER TABLE "screen_stats" ADD CONSTRAINT "screen_stats_screen_id_fkey" FOREIGN KEY ("screen_id") REFERENCES "screens"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "screen_stats" ADD CONSTRAINT "screen_stats_ad_item_id_fkey" FOREIGN KEY ("ad_item_id") REFERENCES "ad_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "screen_stats" ADD CONSTRAINT "screen_stats_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "screen_stats_day_idx" ON "screen_stats"("day");
CREATE INDEX "screen_stats_screen_id_idx" ON "screen_stats"("screen_id");
CREATE INDEX "screen_stats_ad_item_id_idx" ON "screen_stats"("ad_item_id");
CREATE INDEX "screen_stats_store_id_idx" ON "screen_stats"("store_id");

ALTER TABLE screen_stats ENABLE ROW LEVEL SECURITY;
CREATE POLICY screen_stats_read ON screen_stats FOR SELECT USING (app_is_staff());
-- No write policy: the app role cannot insert, change or delete counters itself.

-- One bucket += n. Runs as the owner; the checks below are the only way in.
CREATE FUNCTION screen_stat_bump(p_screen uuid, p_kind text, p_ad uuid, p_store uuid, p_at timestamptz, p_n integer)
  RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  local_t timestamp := p_at AT TIME ZONE 'Asia/Tashkent';
  d date := local_t::date;
  h smallint := extract(hour FROM local_t)::smallint;
BEGIN
  INSERT INTO screen_stats (key, day, hour, screen_id, kind, ad_item_id, store_id, count)
  VALUES (concat_ws('|', d, h, p_screen, p_kind, coalesce(p_ad::text, ''), coalesce(p_store::text, '')), d, h, p_screen, p_kind, p_ad, p_store, p_n)
  ON CONFLICT (key) DO UPDATE SET count = screen_stats.count + EXCLUDED.count;
END $$;
REVOKE ALL ON FUNCTION screen_stat_bump(uuid, text, uuid, uuid, timestamptz, integer) FROM PUBLIC, db_app;

-- A paired device reports its own counters (app.screen_id comes from its token).
-- A device that was offline sends late: up to 7 days back is kept, the future
-- and older times are dropped. Unknown ads or stores are counted without them.
CREATE FUNCTION screen_stat_add(p_kind text, p_ad uuid, p_store uuid, p_at timestamptz, p_n integer)
  RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  s uuid := app_screen_id();
BEGIN
  IF s IS NULL OR NOT EXISTS (SELECT 1 FROM screens WHERE id = s AND active) THEN
    RAISE EXCEPTION 'screen_stat_add: not a paired screen' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_kind NOT IN ('ad_shown', 'kiosk_open', 'route') OR p_n IS NULL OR p_n < 1 OR p_n > 10000 THEN
    RAISE EXCEPTION 'screen_stat_add: bad counter' USING ERRCODE = 'check_violation';
  END IF;
  IF p_at IS NULL OR p_at > now() + interval '10 minutes' OR p_at < now() - interval '7 days' THEN
    RETURN false;
  END IF;
  IF p_ad IS NOT NULL AND NOT EXISTS (SELECT 1 FROM ad_items WHERE id = p_ad) THEN p_ad := NULL; END IF;
  IF p_store IS NOT NULL AND NOT EXISTS (SELECT 1 FROM stores WHERE id = p_store) THEN p_store := NULL; END IF;
  PERFORM screen_stat_bump(s, p_kind, p_ad, p_store, p_at, p_n);
  RETURN true;
END $$;

-- The phone side of a kiosk QR (/k/<screen>/<store>): one scan, only for an
-- active kiosk and a published store. Returns false when nothing was counted.
CREATE FUNCTION kiosk_qr_scan(p_screen uuid, p_store_slug text)
  RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  st uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM screens WHERE id = p_screen AND active AND kind = 'kiosk') THEN RETURN false; END IF;
  SELECT id INTO st FROM stores WHERE slug = p_store_slug AND status = 'published';
  IF st IS NULL THEN RETURN false; END IF;
  PERFORM screen_stat_bump(p_screen, 'qr_scan', NULL, st, now(), 1);
  RETURN true;
END $$;
