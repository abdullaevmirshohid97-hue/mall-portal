-- Ads and playlists for screens (Stage 5 B; PRD F34, F36).
-- An ad is one media file (a WebP picture or an MP4/WebM video) for one screen
-- orientation, optionally linked to a store (its name, unit and floor are shown
-- on the ad) and to a date range. A playlist is an ordered list of ads; every
-- screen that points to the playlist plays it (the playlist is the screen group).
-- Files live in MEDIA_ROOT/public/a/ under random names; the URL is the key.

CREATE TABLE "ad_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "title" TEXT NOT NULL,
    "media_kind" TEXT NOT NULL,
    "media_file" TEXT NOT NULL,
    "media_bytes" INTEGER NOT NULL,
    "orientation" TEXT NOT NULL,
    "duration_s" INTEGER NOT NULL DEFAULT 10,
    "store_id" UUID,
    "starts_at" TIMESTAMP(3),
    "ends_at" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ad_items_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "ad_items" ADD CONSTRAINT "ad_items_title" CHECK (length(btrim("title")) BETWEEN 1 AND 120);
ALTER TABLE "ad_items" ADD CONSTRAINT "ad_items_media_kind" CHECK ("media_kind" IN ('image', 'video'));
ALTER TABLE "ad_items" ADD CONSTRAINT "ad_items_media_file" CHECK ("media_file" ~ '^[0-9a-f-]{36}\.(webp|mp4|webm)$');
ALTER TABLE "ad_items" ADD CONSTRAINT "ad_items_media_bytes" CHECK ("media_bytes" > 0);
ALTER TABLE "ad_items" ADD CONSTRAINT "ad_items_orientation" CHECK ("orientation" IN ('portrait', 'landscape'));
ALTER TABLE "ad_items" ADD CONSTRAINT "ad_items_duration" CHECK ("duration_s" BETWEEN 3 AND 120);
ALTER TABLE "ad_items" ADD CONSTRAINT "ad_items_dates" CHECK ("starts_at" IS NULL OR "ends_at" IS NULL OR "ends_at" > "starts_at");
ALTER TABLE "ad_items" ADD CONSTRAINT "ad_items_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ad_items" ADD CONSTRAINT "ad_items_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE UNIQUE INDEX "ad_items_media_file_key" ON "ad_items"("media_file");
CREATE INDEX "ad_items_store_id_idx" ON "ad_items"("store_id");

CREATE TABLE "playlists" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "playlists_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "playlists" ADD CONSTRAINT "playlists_name" CHECK (length(btrim("name")) BETWEEN 1 AND 80);
ALTER TABLE "playlists" ADD CONSTRAINT "playlists_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- The same ad may appear more than once in a playlist (a sponsor every 3rd slot).
CREATE TABLE "playlist_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "playlist_id" UUID NOT NULL,
    "ad_item_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    CONSTRAINT "playlist_items_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "playlist_items" ADD CONSTRAINT "playlist_items_position" CHECK ("position" >= 0);
ALTER TABLE "playlist_items" ADD CONSTRAINT "playlist_items_playlist_id_fkey" FOREIGN KEY ("playlist_id") REFERENCES "playlists"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "playlist_items" ADD CONSTRAINT "playlist_items_ad_item_id_fkey" FOREIGN KEY ("ad_item_id") REFERENCES "ad_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE UNIQUE INDEX "playlist_items_playlist_id_position_key" ON "playlist_items"("playlist_id", "position");
CREATE INDEX "playlist_items_ad_item_id_idx" ON "playlist_items"("ad_item_id");

ALTER TABLE "screens" ADD COLUMN "playlist_id" UUID;
ALTER TABLE "screens" ADD CONSTRAINT "screens_playlist_id_fkey" FOREIGN KEY ("playlist_id") REFERENCES "playlists"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "screens_playlist_id_idx" ON "screens"("playlist_id");

-- The device may still only report that it is alive: the playlist is the staff's choice.
CREATE OR REPLACE FUNCTION screens_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT app_is_staff() AND (
       NEW.name IS DISTINCT FROM OLD.name OR NEW.kind IS DISTINCT FROM OLD.kind
       OR NEW.orientation IS DISTINCT FROM OLD.orientation OR NEW.zone_key IS DISTINCT FROM OLD.zone_key
       OR NEW.active IS DISTINCT FROM OLD.active OR NEW.created_by_id IS DISTINCT FROM OLD.created_by_id
       OR NEW.playlist_id IS DISTINCT FROM OLD.playlist_id) THEN
    RAISE EXCEPTION 'screens: a device only reports that it is alive' USING ERRCODE = 'check_violation';
  END IF;
  IF app_is_staff() THEN
    NEW.updated_at := CURRENT_TIMESTAMP;
  END IF;
  RETURN NEW;
END $$;

-- ---------------------------------------------------------------------------
-- Row level security. Mall staff manage everything (the app checks the
-- "screens" section). A paired device reads only its own playlist and the ads
-- in it: the screens row it can see (screens_read) names the playlist.
-- ---------------------------------------------------------------------------
CREATE FUNCTION app_screen_playlist_id() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$ SELECT playlist_id FROM screens WHERE id = app_screen_id() $$;

ALTER TABLE ad_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY ad_items_read ON ad_items FOR SELECT USING (
  app_is_staff()
  OR id IN (SELECT ad_item_id FROM playlist_items WHERE playlist_id = app_screen_playlist_id())
);
CREATE POLICY ad_items_write ON ad_items FOR ALL USING (app_is_staff()) WITH CHECK (app_is_staff());

ALTER TABLE playlists ENABLE ROW LEVEL SECURITY;
CREATE POLICY playlists_read ON playlists FOR SELECT USING (app_is_staff() OR id = app_screen_playlist_id());
CREATE POLICY playlists_write ON playlists FOR ALL USING (app_is_staff()) WITH CHECK (app_is_staff());

ALTER TABLE playlist_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY playlist_items_read ON playlist_items FOR SELECT USING (app_is_staff() OR playlist_id = app_screen_playlist_id());
CREATE POLICY playlist_items_write ON playlist_items FOR ALL USING (app_is_staff()) WITH CHECK (app_is_staff());

