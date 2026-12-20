-- Screen statistics hardening (Stage 5 independent review, 2026-12-20).
-- 1. A device counts only ads it can actually play: an ad of its own playlist
--    or the playlist's background ad. Any other ad id is counted without the ad
--    (the screen total still moves, no other advertiser's numbers do).
-- 2. Only a kiosk reports kiosk_open and route; a display's are dropped.
-- 3. Each hourly bucket has a ceiling a real screen cannot pass (an ad every
--    3 s = 1200 an hour; a kiosk touch or route every 6 s = 600; QR scans 600),
--    so one stolen device token cannot add millions.
-- 4. The two entry functions are executable by the app role only, not PUBLIC.

CREATE FUNCTION screen_stat_cap(p_kind text) RETURNS integer
  LANGUAGE sql IMMUTABLE
  AS $$ SELECT CASE p_kind WHEN 'ad_shown' THEN 1200 ELSE 600 END $$;

CREATE OR REPLACE FUNCTION screen_stat_bump(p_screen uuid, p_kind text, p_ad uuid, p_store uuid, p_at timestamptz, p_n integer)
  RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  local_t timestamp := p_at AT TIME ZONE 'Asia/Tashkent';
  d date := local_t::date;
  h smallint := extract(hour FROM local_t)::smallint;
  cap integer := screen_stat_cap(p_kind);
BEGIN
  INSERT INTO screen_stats (key, day, hour, screen_id, kind, ad_item_id, store_id, count)
  VALUES (concat_ws('|', d, h, p_screen, p_kind, coalesce(p_ad::text, ''), coalesce(p_store::text, '')), d, h, p_screen, p_kind, p_ad, p_store, least(p_n, cap))
  ON CONFLICT (key) DO UPDATE SET count = least(screen_stats.count + EXCLUDED.count, cap);
END $$;
REVOKE ALL ON FUNCTION screen_stat_bump(uuid, text, uuid, uuid, timestamptz, integer) FROM PUBLIC, db_app;

CREATE OR REPLACE FUNCTION screen_stat_add(p_kind text, p_ad uuid, p_store uuid, p_at timestamptz, p_n integer)
  RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  s uuid := app_screen_id();
  s_kind text;
  s_playlist uuid;
  s_background uuid;
BEGIN
  SELECT kind, playlist_id INTO s_kind, s_playlist FROM screens WHERE id = s AND active;
  IF s IS NULL OR NOT FOUND THEN
    RAISE EXCEPTION 'screen_stat_add: not a paired screen' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_kind NOT IN ('ad_shown', 'kiosk_open', 'route') OR p_n IS NULL OR p_n < 1 OR p_n > screen_stat_cap(p_kind) THEN
    RAISE EXCEPTION 'screen_stat_add: bad counter' USING ERRCODE = 'check_violation';
  END IF;
  IF p_kind <> 'ad_shown' AND s_kind <> 'kiosk' THEN RETURN false; END IF;
  IF p_at IS NULL OR p_at > now() + interval '10 minutes' OR p_at < now() - interval '7 days' THEN
    RETURN false;
  END IF;
  IF p_ad IS NOT NULL THEN
    SELECT background_ad_id INTO s_background FROM playlists WHERE id = s_playlist;
    IF s_playlist IS NULL OR NOT (
      p_ad IS NOT DISTINCT FROM s_background
      OR EXISTS (SELECT 1 FROM playlist_items WHERE playlist_id = s_playlist AND ad_item_id = p_ad)
    ) THEN
      p_ad := NULL;
    END IF;
  END IF;
  IF p_store IS NOT NULL AND NOT EXISTS (SELECT 1 FROM stores WHERE id = p_store) THEN p_store := NULL; END IF;
  PERFORM screen_stat_bump(s, p_kind, p_ad, p_store, p_at, p_n);
  RETURN true;
END $$;

REVOKE ALL ON FUNCTION screen_stat_add(text, uuid, uuid, timestamptz, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION screen_stat_add(text, uuid, uuid, timestamptz, integer) TO db_app;
REVOKE ALL ON FUNCTION kiosk_qr_scan(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION kiosk_qr_scan(uuid, text) TO db_app;
