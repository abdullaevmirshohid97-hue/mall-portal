-- Playlist templates (Stage 5 B2; PRD F49). A playlist is the template the
-- marketing team builds once and gives to a screen group. New here:
--   * per slot: its own seconds for a picture (else the ad's), a time-of-day
--     window and week days, so one playlist holds the whole day's schedule;
--   * per playlist: a background colour and an optional background ad (a
--     picture or a video shown full-screen behind ads that do not fill the screen).
-- Times are minutes after midnight in Tashkent (UTC+5, no daylight saving).

ALTER TABLE "playlist_items" ADD COLUMN "duration_s" INTEGER;
ALTER TABLE "playlist_items" ADD COLUMN "from_minute" SMALLINT;
ALTER TABLE "playlist_items" ADD COLUMN "to_minute" SMALLINT;
-- Bit 0 = Monday … bit 6 = Sunday; 127 = every day.
ALTER TABLE "playlist_items" ADD COLUMN "days" SMALLINT NOT NULL DEFAULT 127;
ALTER TABLE "playlist_items" ADD CONSTRAINT "playlist_items_duration" CHECK ("duration_s" IS NULL OR "duration_s" BETWEEN 3 AND 120);
-- Both ends or neither; "to" before "from" means the window runs past midnight.
ALTER TABLE "playlist_items" ADD CONSTRAINT "playlist_items_window" CHECK (
  ("from_minute" IS NULL AND "to_minute" IS NULL)
  OR ("from_minute" BETWEEN 0 AND 1439 AND "to_minute" BETWEEN 0 AND 1439 AND "from_minute" <> "to_minute")
);
ALTER TABLE "playlist_items" ADD CONSTRAINT "playlist_items_days" CHECK ("days" BETWEEN 1 AND 127);

ALTER TABLE "playlists" ADD COLUMN "background" TEXT NOT NULL DEFAULT '#000000';
ALTER TABLE "playlists" ADD COLUMN "background_ad_id" UUID;
ALTER TABLE "playlists" ADD CONSTRAINT "playlists_background" CHECK ("background" ~ '^#[0-9a-f]{6}$');
ALTER TABLE "playlists" ADD CONSTRAINT "playlists_background_ad_id_fkey" FOREIGN KEY ("background_ad_id") REFERENCES "ad_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "playlists_background_ad_id_idx" ON "playlists"("background_ad_id");

-- A device may also read the background ad of its own playlist.
DROP POLICY ad_items_read ON ad_items;
CREATE POLICY ad_items_read ON ad_items FOR SELECT USING (
  app_is_staff()
  OR id IN (SELECT ad_item_id FROM playlist_items WHERE playlist_id = app_screen_playlist_id())
  OR id = (SELECT background_ad_id FROM playlists WHERE id = app_screen_playlist_id())
);
