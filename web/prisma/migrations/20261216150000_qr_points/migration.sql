-- QR points (Stage 4 C-D; PRD F15a, F19). A sticker near an entrance, a lift or
-- an escalator carries a short link /q/<code>. Opening it records one scan and
-- sends the person to the map with "You are here" at the point's map zone, or to
-- the bot, or to a small page that offers both. Each point has its own counter,
-- so the mall sees which stickers people actually use.
-- A point refers to a zone by its key in the map document (keys survive new map
-- versions); if a later map drops the zone, the link still opens the map, just
-- without the start point, and the admin page shows a warning.
-- Scans hold no personal data: point, channel, time.

CREATE TABLE "qr_points" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" TEXT NOT NULL,
    "zone_key" TEXT,
    "label" JSONB NOT NULL,
    "target" TEXT NOT NULL DEFAULT 'site',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "qr_points_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "qr_points_code_key" ON "qr_points"("code");

CREATE TABLE "qr_scans" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "point_id" UUID NOT NULL,
    "channel" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "qr_scans_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "qr_scans_point_id_created_at_idx" ON "qr_scans"("point_id", "created_at");

ALTER TABLE "qr_points" ADD CONSTRAINT "qr_points_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
-- A point with scans is switched off, not deleted: the history stays.
ALTER TABLE "qr_scans" ADD CONSTRAINT "qr_scans_point_id_fkey" FOREIGN KEY ("point_id") REFERENCES "qr_points"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Data rules
-- ---------------------------------------------------------------------------
-- Lower-case so a printed code is never ambiguous; fits Telegram's /start
-- payload ("qr-" + code <= 64 chars).
ALTER TABLE "qr_points" ADD CONSTRAINT "qr_points_code_format" CHECK ("code" ~ '^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$');
ALTER TABLE "qr_points" ADD CONSTRAINT "qr_points_zone_key" CHECK ("zone_key" IS NULL OR length("zone_key") BETWEEN 1 AND 80);
ALTER TABLE "qr_points" ADD CONSTRAINT "qr_points_label" CHECK (jsonb_typeof("label") = 'object');
ALTER TABLE "qr_points" ADD CONSTRAINT "qr_points_target" CHECK ("target" IN ('site', 'bot', 'choice'));
ALTER TABLE "qr_scans" ADD CONSTRAINT "qr_scans_channel" CHECK ("channel" IN ('site', 'bot'));

-- The printed code is the sticker: changing it would orphan stickers on the wall.
CREATE FUNCTION qr_points_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."code" <> OLD."code" THEN
    RAISE EXCEPTION 'qr point code cannot change' USING ERRCODE = 'check_violation';
  END IF;
  NEW."updated_at" := CURRENT_TIMESTAMP;
  RETURN NEW;
END $$;
CREATE TRIGGER qr_points_guard BEFORE UPDATE ON "qr_points" FOR EACH ROW EXECUTE FUNCTION qr_points_guard();

-- Scans are a log: never edited.
CREATE FUNCTION qr_scans_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'qr scans are not changed' USING ERRCODE = 'check_violation';
END $$;
CREATE TRIGGER qr_scans_immutable BEFORE UPDATE ON "qr_scans" FOR EACH ROW EXECUTE FUNCTION qr_scans_immutable();

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
-- Anyone (the /q/<code> link runs without a session) may read an active point;
-- staff see all and write. Anyone may add a scan to an active point; only
-- staff read scans. The app limits scans per visitor (rate limit) so a script
-- cannot pump one counter.
ALTER TABLE qr_points ENABLE ROW LEVEL SECURITY;
CREATE POLICY qr_points_read ON qr_points FOR SELECT USING (app_is_staff() OR active);
CREATE POLICY qr_points_write ON qr_points FOR ALL USING (app_is_staff()) WITH CHECK (app_is_staff());

ALTER TABLE qr_scans ENABLE ROW LEVEL SECURITY;
CREATE POLICY qr_scans_read ON qr_scans FOR SELECT USING (app_is_staff());
CREATE POLICY qr_scans_add ON qr_scans FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM qr_points p WHERE p.id = point_id AND p.active));
