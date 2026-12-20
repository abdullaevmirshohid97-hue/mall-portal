-- Promotions (Stage 4 A; PRD F6). A store puts its own products on a promotion
-- with dates, terms and a banner; the mall runs its own campaigns (store_id
-- NULL, e.g. "Black Friday", OPEN_QUESTIONS #73). A promotion is shown only
-- between starts_at and ends_at: after that it disappears from the site by
-- itself (RLS below), no job has to switch it off. ASSUMPTION #74: an ended
-- promotion stays visible to the store and the mall as an archive.
-- ASSUMPTION #83: a store's promotion goes through mall review when the store
-- is under review (same switch as products, F9).

ALTER TABLE "promotions" DROP COLUMN "banner_url";
ALTER TABLE "promotions" ALTER COLUMN "store_id" DROP NOT NULL;
ALTER TABLE "promotions"
  ADD COLUMN "review_note" TEXT,
  ADD COLUMN "created_by_id" TEXT,
  ADD COLUMN "banner_id" UUID,
  ADD COLUMN "banner_format" TEXT,
  ADD COLUMN "banner_width" INTEGER,
  ADD COLUMN "banner_height" INTEGER,
  ADD COLUMN "banner_widths" INTEGER[] NOT NULL DEFAULT '{}';

ALTER TABLE "promotions" ADD CONSTRAINT "promotions_created_by_id_fkey"
  FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "promotion_products" (
    "promotion_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    CONSTRAINT "promotion_products_pkey" PRIMARY KEY ("promotion_id", "product_id")
);
CREATE INDEX "promotion_products_product_id_idx" ON "promotion_products"("product_id");
CREATE INDEX "promotions_status_ends_at_idx" ON "promotions"("status", "ends_at");
ALTER TABLE "promotion_products" ADD CONSTRAINT "promotion_products_promotion_id_fkey"
  FOREIGN KEY ("promotion_id") REFERENCES "promotions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "promotion_products" ADD CONSTRAINT "promotion_products_product_id_fkey"
  FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Data rules
-- ---------------------------------------------------------------------------
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_dates" CHECK ("ends_at" > "starts_at");
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_title_object" CHECK (jsonb_typeof("title") = 'object');
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_review_note_length"
  CHECK ("review_note" IS NULL OR char_length("review_note") <= 500);
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_banner_complete" CHECK (
  ("banner_id" IS NULL AND "banner_format" IS NULL AND "banner_width" IS NULL AND "banner_height" IS NULL)
  OR ("banner_id" IS NOT NULL AND "banner_format" IN ('jpeg', 'png', 'webp') AND "banner_width" > 0 AND "banner_height" > 0)
);

-- A store's promotion holds only that store's products. A mall campaign may
-- hold products of any store (only mall staff write it, see RLS).
CREATE FUNCTION promotion_products_same_store() RETURNS trigger
  LANGUAGE plpgsql AS $$
DECLARE
  promo_store uuid;
BEGIN
  SELECT store_id INTO promo_store FROM promotions WHERE id = NEW.promotion_id;
  IF promo_store IS NOT NULL
     AND promo_store IS DISTINCT FROM (SELECT store_id FROM products WHERE id = NEW.product_id) THEN
    RAISE EXCEPTION 'promotion_products: a store promotion holds only its own products' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER promotion_products_same_store
  BEFORE INSERT OR UPDATE ON promotion_products
  FOR EACH ROW EXECUTE FUNCTION promotion_products_same_store();

CREATE FUNCTION store_can_promote(sid uuid) RETURNS boolean
  LANGUAGE sql STABLE AS $$
  SELECT COALESCE((SELECT can_promote FROM store_permissions WHERE store_id = sid), true)
$$;

-- Guard for store members (mall staff decide reviews and may do anything):
--   * the store's "promotions" switch (F29) must be on for any change;
--   * a promotion never moves to another store;
--   * the review note is the mall's;
--   * under review, a promotion goes live only through the mall: a new one,
--     one that was not live, or a live one whose text, dates or banner changed.
CREATE FUNCTION promotions_guard() RETURNS trigger
  LANGUAGE plpgsql AS $$
DECLARE
  row_store uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.store_id ELSE NEW.store_id END;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.store_id IS DISTINCT FROM OLD.store_id THEN
    RAISE EXCEPTION 'promotions: a promotion cannot move to another store' USING ERRCODE = 'check_violation';
  END IF;
  IF app_is_staff() THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  IF row_store IS NULL OR NOT store_can_promote(row_store) THEN
    RAISE EXCEPTION 'promotions: this store may not run promotions' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  IF (TG_OP = 'INSERT' AND NEW.review_note IS NOT NULL)
     OR (TG_OP = 'UPDATE' AND NEW.review_note IS DISTINCT FROM OLD.review_note AND NEW.review_note IS NOT NULL) THEN
    RAISE EXCEPTION 'promotions: only the mall writes a review note' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.status = 'published' AND store_requires_review(NEW.store_id) AND (
       TG_OP = 'INSERT'
       OR OLD.status <> 'published'
       OR NEW.title IS DISTINCT FROM OLD.title OR NEW.terms IS DISTINCT FROM OLD.terms
       OR NEW.starts_at IS DISTINCT FROM OLD.starts_at OR NEW.ends_at IS DISTINCT FROM OLD.ends_at
       OR NEW.banner_id IS DISTINCT FROM OLD.banner_id) THEN
    RAISE EXCEPTION 'promotions: this promotion needs mall review' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER promotions_guard
  BEFORE INSERT OR UPDATE OR DELETE ON promotions
  FOR EACH ROW EXECUTE FUNCTION promotions_guard();

-- ---------------------------------------------------------------------------
-- Row-level security. Visitors: published, inside its dates, and (for a store
-- promotion) of a published store. Mall staff: everything. Store members:
-- their own store's promotions (mall campaigns too, read only, while live).
-- ---------------------------------------------------------------------------
DROP POLICY promotions_read ON promotions;
CREATE POLICY promotions_read ON promotions FOR SELECT
  USING (
    app_is_staff()
    OR store_id = ANY (app_store_ids())
    OR (
      status = 'published' AND now() >= starts_at AND now() < ends_at
      AND (store_id IS NULL OR EXISTS (SELECT 1 FROM stores s WHERE s.id = store_id AND s.status = 'published'))
    )
  );

ALTER TABLE promotion_products ENABLE ROW LEVEL SECURITY;
-- Visible when its promotion is visible (the subquery runs under promotions RLS).
CREATE POLICY promotion_products_read ON promotion_products FOR SELECT
  USING (EXISTS (SELECT 1 FROM promotions p WHERE p.id = promotion_id));
CREATE POLICY promotion_products_write ON promotion_products FOR ALL
  USING (app_is_staff() OR EXISTS (SELECT 1 FROM promotions p WHERE p.id = promotion_id AND p.store_id = ANY (app_store_ids())))
  WITH CHECK (app_is_staff() OR EXISTS (SELECT 1 FROM promotions p WHERE p.id = promotion_id AND p.store_id = ANY (app_store_ids())));

