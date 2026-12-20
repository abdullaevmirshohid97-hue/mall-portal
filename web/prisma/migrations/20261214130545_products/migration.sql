-- CreateTable
CREATE TABLE "products" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "store_id" UUID NOT NULL,
    "category_id" UUID,
    "name" JSONB NOT NULL,
    "description" JSONB,
    "price_uzs" INTEGER NOT NULL,
    "sale_price_uzs" INTEGER,
    "mxik" TEXT,
    "in_stock" BOOLEAN NOT NULL DEFAULT true,
    "status" "publish_status" NOT NULL DEFAULT 'draft',
    "position" INTEGER NOT NULL DEFAULT 0,
    "search_text" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_images" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "product_id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "bytes" INTEGER NOT NULL,
    "format" TEXT NOT NULL,
    "widths" INTEGER[],
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_images_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "products_store_id_position_idx" ON "products"("store_id", "position");

-- CreateIndex
CREATE INDEX "product_images_product_id_position_idx" ON "product_images"("product_id", "position");

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_images" ADD CONSTRAINT "product_images_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Data rules the app must not be able to break
-- ---------------------------------------------------------------------------
ALTER TABLE "products" ADD CONSTRAINT "products_price_positive" CHECK ("price_uzs" > 0);
ALTER TABLE "products" ADD CONSTRAINT "products_sale_below_price"
  CHECK ("sale_price_uzs" IS NULL OR ("sale_price_uzs" > 0 AND "sale_price_uzs" < "price_uzs"));
ALTER TABLE "products" ADD CONSTRAINT "products_mxik_format" CHECK ("mxik" IS NULL OR "mxik" ~ '^[0-9]{17}$');
ALTER TABLE "product_images" ADD CONSTRAINT "product_images_format"
  CHECK ("format" IN ('jpeg', 'png', 'webp'));

-- The image's store must be its product's store (RLS trusts product_images.store_id).
CREATE FUNCTION product_images_store_matches() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.store_id IS DISTINCT FROM (SELECT store_id FROM products WHERE id = NEW.product_id) THEN
    RAISE EXCEPTION 'product_images.store_id must equal the product''s store_id';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER product_images_store_matches
  BEFORE INSERT OR UPDATE ON product_images
  FOR EACH ROW EXECUTE FUNCTION product_images_store_matches();

-- ---------------------------------------------------------------------------
-- Row-level security (same model as stores, Stage 1 B):
--   visitors: published products of published stores;
--   mall staff: everything; store members: their own stores.
-- ---------------------------------------------------------------------------
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
CREATE POLICY products_read ON products FOR SELECT
  USING (
    app_is_staff()
    OR store_id = ANY (app_store_ids())
    OR (status = 'published' AND EXISTS (SELECT 1 FROM stores s WHERE s.id = store_id AND s.status = 'published'))
  );
CREATE POLICY products_write ON products FOR ALL
  USING (app_is_staff() OR store_id = ANY (app_store_ids()))
  WITH CHECK (app_is_staff() OR store_id = ANY (app_store_ids()));

ALTER TABLE product_images ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_images_read ON product_images FOR SELECT
  USING (
    app_is_staff()
    OR store_id = ANY (app_store_ids())
    OR EXISTS (
      SELECT 1 FROM products p JOIN stores s ON s.id = p.store_id
      WHERE p.id = product_id AND p.status = 'published' AND s.status = 'published'
    )
  );
CREATE POLICY product_images_write ON product_images FOR ALL
  USING (app_is_staff() OR store_id = ANY (app_store_ids()))
  WITH CHECK (app_is_staff() OR store_id = ANY (app_store_ids()));
