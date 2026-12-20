-- Screens and kiosks (Stage 5 A; PRD F34, F35; ARCHITECTURE 1.1 "ekran.[domen]").
-- A device, not a person, signs in: the superadmin registers a screen and gives
-- it a one-time pairing code (8 digits, 15 minutes); the device trades the code
-- for its own long-lived token. Only hashes are stored. Revoking the token (or
-- switching the screen off) sends the device back to the pairing page.

CREATE TABLE "screens" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "orientation" TEXT NOT NULL DEFAULT 'portrait',
    "zone_key" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "last_seen_at" TIMESTAMP(3),
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "screens_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "screens" ADD CONSTRAINT "screens_name" CHECK (length(btrim("name")) BETWEEN 1 AND 80);
ALTER TABLE "screens" ADD CONSTRAINT "screens_kind" CHECK ("kind" IN ('kiosk', 'display'));
ALTER TABLE "screens" ADD CONSTRAINT "screens_orientation" CHECK ("orientation" IN ('portrait', 'landscape'));
ALTER TABLE "screens" ADD CONSTRAINT "screens_zone_key" CHECK ("zone_key" IS NULL OR length("zone_key") BETWEEN 1 AND 80);
ALTER TABLE "screens" ADD CONSTRAINT "screens_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- One open code per screen at a time (a new code replaces the old one).
CREATE TABLE "screen_pairings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "screen_id" UUID NOT NULL,
    "code_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "used_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "screen_pairings_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "screen_pairings_code_hash_key" ON "screen_pairings"("code_hash");
CREATE INDEX "screen_pairings_screen_id_idx" ON "screen_pairings"("screen_id");
ALTER TABLE "screen_pairings" ADD CONSTRAINT "screen_pairings_screen_id_fkey" FOREIGN KEY ("screen_id") REFERENCES "screens"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "screen_tokens" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "screen_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),
    CONSTRAINT "screen_tokens_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "screen_tokens_token_hash_key" ON "screen_tokens"("token_hash");
CREATE INDEX "screen_tokens_screen_id_idx" ON "screen_tokens"("screen_id");
ALTER TABLE "screen_tokens" ADD CONSTRAINT "screen_tokens_screen_id_fkey" FOREIGN KEY ("screen_id") REFERENCES "screens"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The device's identity for RLS: set per transaction by withScreenDb (server/db.ts),
-- only after its token was checked.
CREATE FUNCTION app_screen_id() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.screen_id', true), '')::uuid $$;

-- ---------------------------------------------------------------------------
-- Row level security. Mall staff manage screens; a paired device reads only
-- its own row. Pairing codes and tokens are like the auth tables: no RLS, only
-- server/screens.ts touches them, and they hold hashes only.
-- ---------------------------------------------------------------------------
ALTER TABLE screens ENABLE ROW LEVEL SECURITY;
CREATE POLICY screens_read ON screens FOR SELECT USING (app_is_staff() OR id = app_screen_id());
CREATE POLICY screens_write ON screens FOR ALL USING (app_is_staff()) WITH CHECK (app_is_staff());
-- The device may only move its own "last seen" clock (checked again in the trigger).
CREATE POLICY screens_device_seen ON screens FOR UPDATE USING (id = app_screen_id()) WITH CHECK (id = app_screen_id());

CREATE FUNCTION screens_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT app_is_staff() AND (
       NEW.name IS DISTINCT FROM OLD.name OR NEW.kind IS DISTINCT FROM OLD.kind
       OR NEW.orientation IS DISTINCT FROM OLD.orientation OR NEW.zone_key IS DISTINCT FROM OLD.zone_key
       OR NEW.active IS DISTINCT FROM OLD.active OR NEW.created_by_id IS DISTINCT FROM OLD.created_by_id) THEN
    RAISE EXCEPTION 'screens: a device only reports that it is alive' USING ERRCODE = 'check_violation';
  END IF;
  IF app_is_staff() THEN
    NEW.updated_at := CURRENT_TIMESTAMP;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER screens_guard BEFORE UPDATE ON "screens" FOR EACH ROW EXECUTE FUNCTION screens_guard();

-- A "screens" section in roles (ads, playlists and screen status; F34).
-- Nobody gets it automatically: the superadmin grants it (ASSUMPTION #43: a marketing role).
UPDATE "roles" SET "sections" = "sections" || '{"screens": "none"}'::jsonb WHERE NOT ("sections" ? 'screens');
