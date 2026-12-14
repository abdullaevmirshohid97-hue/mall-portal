-- Moderation queue (Stage 2B; PRD F9): a store's product goes live only after
-- the mall approves it, unless the superadmin turned review off for that store.

-- New status between draft and published. Not used in this migration, so it is
-- safe inside the migration transaction.
ALTER TYPE "publish_status" ADD VALUE IF NOT EXISTS 'pending' BEFORE 'published';

-- Per-store switch in the permission matrix (F29). On by default: a new store
-- is reviewed until the mall trusts it.
ALTER TABLE "store_permissions" ADD COLUMN "requires_review" BOOLEAN NOT NULL DEFAULT true;

-- Why the mall sent a product back (shown to the store in the cabinet).
ALTER TABLE "products" ADD COLUMN "review_note" TEXT;
ALTER TABLE "products" ADD CONSTRAINT "products_review_note_length"
  CHECK ("review_note" IS NULL OR char_length("review_note") <= 500);

-- ---------------------------------------------------------------------------
-- Guards the app cannot bypass. Mall staff (app.is_mall_staff) are not limited.
-- A store member of a store under review may not:
--   * put a product live (status -> published), or
--   * change what customers read (name, description, category, MXIK) or the
--     photos of a product that is live.
-- Price, sale price, stock flag and order stay editable while live.
-- ---------------------------------------------------------------------------
CREATE FUNCTION store_requires_review(sid uuid) RETURNS boolean
  LANGUAGE sql STABLE AS $$
  SELECT COALESCE((SELECT requires_review FROM store_permissions WHERE store_id = sid), true)
$$;

CREATE FUNCTION products_review_guard() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF app_is_staff() OR NEW.status <> 'published' OR NOT store_requires_review(NEW.store_id) THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT'
     OR OLD.status IS DISTINCT FROM 'published'
     OR NEW.name IS DISTINCT FROM OLD.name
     OR NEW.description IS DISTINCT FROM OLD.description
     OR NEW.category_id IS DISTINCT FROM OLD.category_id
     OR NEW.mxik IS DISTINCT FROM OLD.mxik THEN
    RAISE EXCEPTION 'products: this change needs mall review' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER products_review_guard
  BEFORE INSERT OR UPDATE ON products
  FOR EACH ROW EXECUTE FUNCTION products_review_guard();

CREATE FUNCTION product_images_review_guard() RETURNS trigger
  LANGUAGE plpgsql AS $$
DECLARE
  pid uuid := COALESCE(NEW.product_id, OLD.product_id);
  sid uuid := COALESCE(NEW.store_id, OLD.store_id);
BEGIN
  -- A deleted product (cascade) is no longer visible here, so its photos may go.
  IF NOT app_is_staff()
     AND store_requires_review(sid)
     AND EXISTS (SELECT 1 FROM products WHERE id = pid AND status = 'published') THEN
    RAISE EXCEPTION 'product_images: photos of a live product need mall review' USING ERRCODE = 'check_violation';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
CREATE TRIGGER product_images_review_guard
  BEFORE INSERT OR UPDATE OR DELETE ON product_images
  FOR EACH ROW EXECUTE FUNCTION product_images_review_guard();

CREATE INDEX "products_status_updated_idx" ON "products" ("status", "updated_at");
