-- Codex review of Stage 5 (PR #5): the hourly ceiling (1200 ad_shown, 600 of
-- the other kinds) held per bucket row, and a row's key includes the ad and the
-- store. A forged or stolen device could add 1200 ad_shown for EVERY ad of its
-- playlist in one hour, so the screen's total passed what a real screen can show.
-- The ceiling now holds for the screen's whole hour of each kind; what is over
-- it is dropped. An advisory lock per (screen, hour, kind) keeps two parallel
-- batches from both reading the same "room left".

CREATE INDEX "screen_stats_screen_id_day_hour_kind_idx" ON "screen_stats"("screen_id", "day", "hour", "kind");

CREATE OR REPLACE FUNCTION screen_stat_bump(p_screen uuid, p_kind text, p_ad uuid, p_store uuid, p_at timestamptz, p_n integer)
  RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  local_t timestamp := p_at AT TIME ZONE 'Asia/Tashkent';
  d date := local_t::date;
  h smallint := extract(hour FROM local_t)::smallint;
  cap integer := screen_stat_cap(p_kind);
  used bigint;
  n integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(concat_ws('|', 'screen_stat', p_screen, to_char(d, 'YYYY-MM-DD'), h, p_kind), 0));
  SELECT coalesce(sum(count), 0) INTO used
    FROM screen_stats WHERE screen_id = p_screen AND day = d AND hour = h AND kind = p_kind;
  n := least(p_n, cap - used)::integer;
  IF n <= 0 THEN
    RETURN;
  END IF;
  INSERT INTO screen_stats (key, day, hour, screen_id, kind, ad_item_id, store_id, count)
  VALUES (concat_ws('|', d, h, p_screen, p_kind, coalesce(p_ad::text, ''), coalesce(p_store::text, '')), d, h, p_screen, p_kind, p_ad, p_store, n)
  ON CONFLICT (key) DO UPDATE SET count = screen_stats.count + EXCLUDED.count;
END $$;
REVOKE ALL ON FUNCTION screen_stat_bump(uuid, text, uuid, uuid, timestamptz, integer) FROM PUBLIC, db_app;
