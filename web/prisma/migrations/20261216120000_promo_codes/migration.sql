-- Promo codes (Stage 4 B; PRD F27). A store (switch "can_promo_code", F29) or
-- the mall (store_id NULL: valid in every store) creates a code with dates, a
-- discount and an optional use limit. Until online orders exist (R2) a code is
-- used at the till: the store enters it in the cabinet and the use is recorded,
-- so promotion -> sale links show up in analytics. ASSUMPTION #84: one code
-- text is unique in the whole mall (a customer must not get two meanings).

CREATE TYPE "promo_kind" AS ENUM ('percent', 'amount');

CREATE TABLE "promo_codes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "store_id" UUID,
    "promotion_id" UUID,
    "code" TEXT NOT NULL,
    "kind" "promo_kind" NOT NULL,
    "value" INTEGER NOT NULL,
    "starts_at" TIMESTAMP(3) NOT NULL,
    "ends_at" TIMESTAMP(3) NOT NULL,
    "max_uses" INTEGER,
    "uses" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "promo_codes_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "promo_codes_code_key" ON "promo_codes"("code");
CREATE INDEX "promo_codes_store_id_idx" ON "promo_codes"("store_id");
CREATE INDEX "promo_codes_promotion_id_idx" ON "promo_codes"("promotion_id");

CREATE TABLE "promo_redemptions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code_id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "channel" TEXT NOT NULL DEFAULT 'till',
    "order_uzs" INTEGER,
    "discount_uzs" INTEGER,
    "redeemed_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "promo_redemptions_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "promo_redemptions_code_id_idx" ON "promo_redemptions"("code_id");
CREATE INDEX "promo_redemptions_store_id_created_at_idx" ON "promo_redemptions"("store_id", "created_at");

ALTER TABLE "promo_codes" ADD CONSTRAINT "promo_codes_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "promo_codes" ADD CONSTRAINT "promo_codes_promotion_id_fkey" FOREIGN KEY ("promotion_id") REFERENCES "promotions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "promo_codes" ADD CONSTRAINT "promo_codes_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "promo_redemptions" ADD CONSTRAINT "promo_redemptions_code_id_fkey" FOREIGN KEY ("code_id") REFERENCES "promo_codes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "promo_redemptions" ADD CONSTRAINT "promo_redemptions_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "promo_redemptions" ADD CONSTRAINT "promo_redemptions_redeemed_by_id_fkey" FOREIGN KEY ("redeemed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Data rules
-- ---------------------------------------------------------------------------
ALTER TABLE "promo_codes" ADD CONSTRAINT "promo_codes_code_format" CHECK ("code" ~ '^[A-Z0-9][A-Z0-9-]{2,18}[A-Z0-9]$');
ALTER TABLE "promo_codes" ADD CONSTRAINT "promo_codes_value" CHECK (
  ("kind" = 'percent' AND "value" BETWEEN 1 AND 90) OR ("kind" = 'amount' AND "value" BETWEEN 1000 AND 100000000)
);
ALTER TABLE "promo_codes" ADD CONSTRAINT "promo_codes_dates" CHECK ("ends_at" > "starts_at");
ALTER TABLE "promo_codes" ADD CONSTRAINT "promo_codes_limit" CHECK ("max_uses" IS NULL OR "max_uses" BETWEEN 1 AND 1000000);
-- The use counter never passes the limit, even if two tills redeem at once.
ALTER TABLE "promo_codes" ADD CONSTRAINT "promo_codes_uses" CHECK ("uses" >= 0 AND ("max_uses" IS NULL OR "uses" <= "max_uses"));
ALTER TABLE "promo_redemptions" ADD CONSTRAINT "promo_redemptions_channel" CHECK ("channel" IN ('till', 'online'));
ALTER TABLE "promo_redemptions" ADD CONSTRAINT "promo_redemptions_amounts" CHECK (
  ("order_uzs" IS NULL OR "order_uzs" > 0) AND ("discount_uzs" IS NULL OR "discount_uzs" >= 0)
);

CREATE FUNCTION store_can_promo_code(sid uuid) RETURNS boolean
  LANGUAGE sql STABLE AS $$
  SELECT COALESCE((SELECT can_promo_code FROM store_permissions WHERE store_id = sid), false)
$$;

-- Store members: only with the promo code switch on; never move a code to another
-- store, never touch the use counter by hand (it moves only with a redemption).
CREATE FUNCTION promo_codes_guard() RETURNS trigger
  LANGUAGE plpgsql AS $$
DECLARE
  row_store uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.store_id ELSE NEW.store_id END;
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.store_id IS DISTINCT FROM OLD.store_id OR NEW.code IS DISTINCT FROM OLD.code) THEN
    RAISE EXCEPTION 'promo_codes: a code cannot change its text or store' USING ERRCODE = 'check_violation';
  END IF;
  IF current_setting('app.promo_redeeming', true) = 'on' AND TG_OP = 'UPDATE' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.uses IS DISTINCT FROM OLD.uses THEN
    RAISE EXCEPTION 'promo_codes: uses change only with a redemption' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'INSERT' AND NEW.uses <> 0 THEN
    RAISE EXCEPTION 'promo_codes: a new code has no uses' USING ERRCODE = 'check_violation';
  END IF;
  IF app_is_staff() THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  IF row_store IS NULL OR NOT store_can_promo_code(row_store) THEN
    RAISE EXCEPTION 'promo_codes: this store may not run promo codes' USING ERRCODE = 'check_violation';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER promo_codes_guard
  BEFORE INSERT OR UPDATE OR DELETE ON promo_codes
  FOR EACH ROW EXECUTE FUNCTION promo_codes_guard();

-- A redemption bumps the counter in the same statement; the CHECK above refuses
-- the one that would pass the limit. A store's code is used only in that store.
-- SECURITY DEFINER: runs as the owner, so a store's session can bump a MALL code's
-- counter without getting any write right on mall codes (RLS does not apply to
-- the owner). It checks the store itself, below.
CREATE FUNCTION promo_redemptions_apply() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  c promo_codes%ROWTYPE;
BEGIN
  SELECT * INTO c FROM promo_codes WHERE id = NEW.code_id FOR UPDATE;
  IF c.store_id IS NOT NULL AND c.store_id <> NEW.store_id THEN
    RAISE EXCEPTION 'promo_redemptions: this code belongs to another store' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT c.active OR now() < c.starts_at OR now() >= c.ends_at THEN
    RAISE EXCEPTION 'promo_redemptions: this code is not valid now' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM set_config('app.promo_redeeming', 'on', true);
  UPDATE promo_codes SET uses = uses + 1, updated_at = now() WHERE id = c.id;
  PERFORM set_config('app.promo_redeeming', 'off', true);
  RETURN NEW;
END $$;
CREATE TRIGGER promo_redemptions_apply
  BEFORE INSERT ON promo_redemptions
  FOR EACH ROW EXECUTE FUNCTION promo_redemptions_apply();

-- Redemptions are a record: no edits; only the mall may delete (a mistake).
CREATE FUNCTION promo_redemptions_immutable() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' OR NOT app_is_staff() THEN
    RAISE EXCEPTION 'promo_redemptions: a redemption is a record and is not changed' USING ERRCODE = 'check_violation';
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER promo_redemptions_immutable
  BEFORE UPDATE OR DELETE ON promo_redemptions
  FOR EACH ROW EXECUTE FUNCTION promo_redemptions_immutable();

-- ---------------------------------------------------------------------------
-- Row-level security. Codes are not public (a store may hand them out privately);
-- the site shows a code only through its live promotion (server code, ASSUMPTION
-- #84). Store members see their own codes and the mall's codes (to accept them
-- at the till); mall staff see everything.
-- ---------------------------------------------------------------------------
ALTER TABLE promo_codes ENABLE ROW LEVEL SECURITY;
CREATE POLICY promo_codes_read ON promo_codes FOR SELECT
  USING (
    app_is_staff()
    OR store_id = ANY (app_store_ids())
    OR (store_id IS NULL AND cardinality(app_store_ids()) > 0)
    OR (promotion_id IS NOT NULL AND active AND now() >= starts_at AND now() < ends_at
        AND EXISTS (SELECT 1 FROM promotions p WHERE p.id = promotion_id))
  );
CREATE POLICY promo_codes_write ON promo_codes FOR ALL
  USING (app_is_staff() OR store_id = ANY (app_store_ids()))
  WITH CHECK (app_is_staff() OR store_id = ANY (app_store_ids()));

ALTER TABLE promo_redemptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY promo_redemptions_read ON promo_redemptions FOR SELECT
  USING (app_is_staff() OR store_id = ANY (app_store_ids()));
CREATE POLICY promo_redemptions_write ON promo_redemptions FOR ALL
  USING (app_is_staff() OR store_id = ANY (app_store_ids()))
  WITH CHECK (app_is_staff() OR store_id = ANY (app_store_ids()));
