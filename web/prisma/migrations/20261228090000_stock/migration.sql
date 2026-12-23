-- Stage 9: product variants and the stock ledger (PRD F40).
--   * Every product has at least one variant; the "default" one stands for a
--     product without sizes or colours.
--   * stock_movements is the ledger: rows are only added, never changed.
--   * stock_levels is the running total per variant, kept by a trigger. It can
--     never go below zero and never reserves more than is on hand, so two tills
--     selling the last item cannot both succeed.
--   * products.in_stock follows the levels once a product's stock is tracked.

ALTER TABLE "products" ADD COLUMN "track_stock" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "product_variants" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "product_id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "size" TEXT,
    "color" TEXT,
    "sku" TEXT,
    "barcode" TEXT,
    "price_uzs" INTEGER,
    "low_stock_at" INTEGER NOT NULL DEFAULT 2,
    "position" INTEGER NOT NULL DEFAULT 0,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "product_variants_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "product_variants_size_len" CHECK ("size" IS NULL OR char_length("size") BETWEEN 1 AND 40),
    CONSTRAINT "product_variants_color_len" CHECK ("color" IS NULL OR char_length("color") BETWEEN 1 AND 40),
    CONSTRAINT "product_variants_sku_format" CHECK ("sku" IS NULL OR "sku" ~ '^[A-Za-z0-9._/-]{1,40}$'),
    CONSTRAINT "product_variants_barcode_format" CHECK ("barcode" IS NULL OR "barcode" ~ '^[0-9A-Za-z]{4,32}$'),
    CONSTRAINT "product_variants_price" CHECK ("price_uzs" IS NULL OR "price_uzs" BETWEEN 1 AND 2000000000),
    CONSTRAINT "product_variants_low" CHECK ("low_stock_at" BETWEEN 0 AND 100000)
);
CREATE INDEX "product_variants_product_id_idx" ON "product_variants"("product_id");
CREATE UNIQUE INDEX "product_variants_one_default" ON "product_variants"("product_id") WHERE "is_default";
CREATE UNIQUE INDEX "product_variants_store_sku" ON "product_variants"("store_id", "sku") WHERE "sku" IS NOT NULL;
CREATE UNIQUE INDEX "product_variants_store_barcode" ON "product_variants"("store_id", "barcode") WHERE "barcode" IS NOT NULL;
ALTER TABLE "product_variants" ADD CONSTRAINT "product_variants_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "product_variants" ADD CONSTRAINT "product_variants_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "stock_levels" (
    "variant_id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "on_hand" INTEGER NOT NULL DEFAULT 0,
    "reserved" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "stock_levels_pkey" PRIMARY KEY ("variant_id"),
    CONSTRAINT "stock_levels_on_hand" CHECK ("on_hand" >= 0),
    CONSTRAINT "stock_levels_reserved" CHECK ("reserved" >= 0 AND "reserved" <= "on_hand")
);
CREATE INDEX "stock_levels_store_id_idx" ON "stock_levels"("store_id");
ALTER TABLE "stock_levels" ADD CONSTRAINT "stock_levels_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "stock_levels" ADD CONSTRAINT "stock_levels_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "stock_movements" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "seq" BIGINT GENERATED ALWAYS AS IDENTITY,
    "store_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "qty" INTEGER NOT NULL,
    "batch_no" TEXT,
    "unit_cost_uzs" INTEGER,
    "received_on" DATE,
    "reason" TEXT,
    "ref_type" TEXT,
    "ref_id" UUID,
    "idem_key" TEXT,
    "actor_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "stock_movements_kind" CHECK ("kind" IN ('receipt', 'sale', 'return', 'adjust', 'count', 'reserve', 'release', 'fulfil')),
    CONSTRAINT "stock_movements_qty" CHECK ("qty" <> 0 AND abs("qty") <= 1000000),
    -- The sign follows the kind: receipts add, sales take away, a correction may do either.
    CONSTRAINT "stock_movements_sign" CHECK (
        ("kind" IN ('receipt', 'return', 'reserve', 'release', 'fulfil') AND "qty" > 0)
        OR ("kind" = 'sale' AND "qty" < 0)
        OR "kind" IN ('adjust', 'count')
    ),
    CONSTRAINT "stock_movements_reason" CHECK ("kind" NOT IN ('adjust', 'count') OR char_length(coalesce("reason", '')) BETWEEN 3 AND 300),
    CONSTRAINT "stock_movements_reason_len" CHECK ("reason" IS NULL OR char_length("reason") <= 300),
    CONSTRAINT "stock_movements_cost" CHECK ("unit_cost_uzs" IS NULL OR ("kind" = 'receipt' AND "unit_cost_uzs" BETWEEN 0 AND 2000000000)),
    CONSTRAINT "stock_movements_batch" CHECK ("batch_no" IS NULL OR ("kind" = 'receipt' AND char_length("batch_no") BETWEEN 1 AND 40)),
    CONSTRAINT "stock_movements_idem" CHECK ("idem_key" IS NULL OR char_length("idem_key") BETWEEN 8 AND 80)
);
CREATE UNIQUE INDEX "stock_movements_seq_key" ON "stock_movements"("seq");
CREATE INDEX "stock_movements_store_id_created_at_idx" ON "stock_movements"("store_id", "created_at");
CREATE INDEX "stock_movements_variant_id_idx" ON "stock_movements"("variant_id");
CREATE INDEX "stock_movements_ref_idx" ON "stock_movements"("ref_type", "ref_id");
-- One movement per idempotency key and store: a repeated click or request is not counted twice.
CREATE UNIQUE INDEX "stock_movements_idem_key" ON "stock_movements"("store_id", "idem_key") WHERE "idem_key" IS NOT NULL;
-- History outlives mistakes: a variant or store with movements cannot be deleted.
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

-- A variant belongs to its product's store; the default variant cannot be removed by the app.
CREATE FUNCTION product_variants_guard() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.is_default AND current_user = 'db_app' THEN
      RAISE EXCEPTION 'product_variants: the default variant stays while the product exists' USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF NEW.store_id IS DISTINCT FROM (SELECT store_id FROM products WHERE id = NEW.product_id) THEN
    RAISE EXCEPTION 'product_variants: store does not match the product' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'UPDATE' AND (NEW.product_id <> OLD.product_id OR NEW.is_default <> OLD.is_default) THEN
    RAISE EXCEPTION 'product_variants: product and default flag are fixed' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.is_default AND NEW.archived THEN
    RAISE EXCEPTION 'product_variants: the default variant cannot be archived' USING ERRCODE = 'check_violation';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER product_variants_guard
  BEFORE INSERT OR UPDATE OR DELETE ON product_variants
  FOR EACH ROW EXECUTE FUNCTION product_variants_guard();

-- Recomputes "in stock" of a tracked product from its live variants.
CREATE FUNCTION product_sync_stock(pid uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  UPDATE products p SET in_stock = EXISTS (
      SELECT 1 FROM product_variants v JOIN stock_levels l ON l.variant_id = v.id
      WHERE v.product_id = pid AND NOT v.archived AND l.on_hand - l.reserved > 0)
  WHERE p.id = pid AND p.track_stock;
END $$;
REVOKE ALL ON FUNCTION product_sync_stock(uuid) FROM PUBLIC;

-- Each new variant gets its running total; each new product gets its default variant.
CREATE FUNCTION product_variants_level() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  INSERT INTO stock_levels (variant_id, store_id) VALUES (NEW.id, NEW.store_id);
  RETURN NEW;
END $$;
CREATE TRIGGER product_variants_level
  AFTER INSERT ON product_variants
  FOR EACH ROW EXECUTE FUNCTION product_variants_level();

CREATE FUNCTION product_variants_archived() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  PERFORM product_sync_stock(NEW.product_id);
  RETURN NEW;
END $$;
CREATE TRIGGER product_variants_archived
  AFTER UPDATE OF archived ON product_variants
  FOR EACH ROW EXECUTE FUNCTION product_variants_archived();

CREATE FUNCTION products_default_variant() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  INSERT INTO product_variants (product_id, store_id, is_default) VALUES (NEW.id, NEW.store_id, true);
  RETURN NEW;
END $$;
CREATE TRIGGER products_default_variant
  AFTER INSERT ON products
  FOR EACH ROW EXECUTE FUNCTION products_default_variant();

-- Once tracked, "in stock" comes from the ledger: the app cannot set it or switch tracking off.
CREATE FUNCTION products_stock_flag() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF current_user = 'db_app' AND OLD.track_stock THEN
    NEW.track_stock := true;
    NEW.in_stock := OLD.in_stock;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER products_stock_flag
  BEFORE UPDATE ON products
  FOR EACH ROW EXECUTE FUNCTION products_stock_flag();

-- The ledger: check the movement, then move the running total under a row lock.
CREATE FUNCTION stock_movements_apply() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v record;
  lvl record;
  d_on integer := 0;
  d_res integer := 0;
BEGIN
  SELECT id, store_id, product_id, archived INTO v FROM product_variants WHERE id = NEW.variant_id;
  IF v.id IS NULL OR v.store_id <> NEW.store_id THEN
    RAISE EXCEPTION 'stock_movements: variant of another store' USING ERRCODE = 'check_violation';
  END IF;
  IF v.archived AND NEW.kind IN ('receipt', 'reserve') THEN
    RAISE EXCEPTION 'stock_movements: variant is archived' USING ERRCODE = 'check_violation';
  END IF;
  CASE NEW.kind
    WHEN 'receipt', 'return', 'adjust', 'count', 'sale' THEN d_on := NEW.qty;
    WHEN 'reserve' THEN d_res := NEW.qty;
    WHEN 'release' THEN d_res := -NEW.qty;
    WHEN 'fulfil' THEN d_on := -NEW.qty; d_res := -NEW.qty;
  END CASE;
  SELECT on_hand, reserved INTO lvl FROM stock_levels WHERE variant_id = NEW.variant_id FOR UPDATE;
  IF lvl.on_hand + d_on < 0 OR lvl.reserved + d_res < 0 OR lvl.reserved + d_res > lvl.on_hand + d_on THEN
    RAISE EXCEPTION 'stock: not enough (on hand %, reserved %)', lvl.on_hand, lvl.reserved USING ERRCODE = 'check_violation', HINT = 'not_enough_stock';
  END IF;
  UPDATE stock_levels SET on_hand = on_hand + d_on, reserved = reserved + d_res, updated_at = now() WHERE variant_id = NEW.variant_id;
  UPDATE products SET track_stock = true WHERE id = v.product_id AND NOT track_stock;
  PERFORM product_sync_stock(v.product_id);
  RETURN NEW;
END $$;
CREATE TRIGGER stock_movements_apply
  AFTER INSERT ON stock_movements
  FOR EACH ROW EXECUTE FUNCTION stock_movements_apply();

-- Visitors see only "in / low / out" per variant of a live product, never the numbers.
CREATE FUNCTION variant_availability(p_product uuid)
  RETURNS TABLE (variant_id uuid, state text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT v.id,
         CASE
           WHEN NOT p.track_stock THEN CASE WHEN p.in_stock THEN 'in' ELSE 'out' END
           WHEN l.on_hand - l.reserved <= 0 THEN 'out'
           WHEN l.on_hand - l.reserved <= v.low_stock_at THEN 'low'
           ELSE 'in'
         END
  FROM product_variants v
  JOIN products p ON p.id = v.product_id
  JOIN stores s ON s.id = p.store_id
  JOIN stock_levels l ON l.variant_id = v.id
  WHERE v.product_id = p_product AND NOT v.archived
    AND (app_is_staff() OR p.store_id = ANY (app_store_ids()) OR (p.status = 'published' AND s.status = 'published'))
  ORDER BY v.is_default DESC, v.position, v.created_at
$$;

-- ---------------------------------------------------------------------------
-- Rights and row-level security
-- ---------------------------------------------------------------------------
REVOKE UPDATE, DELETE, TRUNCATE ON stock_movements FROM db_app;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON stock_levels FROM db_app;

ALTER TABLE product_variants ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_variants_read ON product_variants FOR SELECT
  USING (
    app_is_staff()
    OR store_id = ANY (app_store_ids())
    OR EXISTS (
      SELECT 1 FROM products p JOIN stores s ON s.id = p.store_id
      WHERE p.id = product_id AND p.status = 'published' AND s.status = 'published'
    )
  );
CREATE POLICY product_variants_write ON product_variants FOR ALL
  USING (app_is_staff() OR store_id = ANY (app_store_ids()))
  WITH CHECK (app_is_staff() OR store_id = ANY (app_store_ids()));

ALTER TABLE stock_levels ENABLE ROW LEVEL SECURITY;
CREATE POLICY stock_levels_read ON stock_levels FOR SELECT
  USING (app_is_staff() OR store_id = ANY (app_store_ids()));

ALTER TABLE stock_movements ENABLE ROW LEVEL SECURITY;
CREATE POLICY stock_movements_rw ON stock_movements FOR ALL
  USING (app_is_staff() OR store_id = ANY (app_store_ids()))
  WITH CHECK (app_is_staff() OR store_id = ANY (app_store_ids()));

-- Every existing product gets its default variant (and, by trigger, a zero level).
INSERT INTO product_variants (product_id, store_id, is_default)
SELECT id, store_id, true FROM products;
