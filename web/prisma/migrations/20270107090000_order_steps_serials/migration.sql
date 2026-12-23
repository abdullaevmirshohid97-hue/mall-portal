-- 1.3.0: extra order steps per store (F23) and per-unit serial numbers (F40).

-- ------------------------------------------------------------------ order steps
-- The superadmin picks which extra steps a store's orders go through. Steps only
-- inform: money, stock and the pickup code still follow orders.status alone.
--   accepted, packing  while the order is "new" (before "ready")
--   on_the_way         a delivery order that is "ready"
ALTER TABLE "store_permissions" ADD COLUMN "order_steps" TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE "store_permissions" ADD CONSTRAINT "store_permissions_order_steps"
  CHECK ("order_steps" <@ ARRAY['accepted', 'packing', 'on_the_way'] AND cardinality("order_steps") <= 3);
ALTER TABLE "orders" ADD COLUMN "step" TEXT;
ALTER TABLE "orders" ADD CONSTRAINT "orders_step" CHECK (
  "step" IS NULL
  OR ("step" IN ('accepted', 'packing') AND "status" = 'new')
  OR ("step" = 'on_the_way' AND "status" = 'ready' AND "fulfilment" = 'delivery'));

CREATE FUNCTION orders_step_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  -- A new status starts without a step (this runs before the CHECK above).
  IF NEW.status <> OLD.status THEN
    NEW.step := NULL;
    RETURN NEW;
  END IF;
  IF NEW.step IS DISTINCT FROM OLD.step THEN
    IF NEW.step IS NULL OR (OLD.step = 'packing' AND NEW.step = 'accepted') THEN
      RAISE EXCEPTION 'orders: steps go forward only' USING ERRCODE = 'check_violation';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM store_permissions p WHERE p.store_id = NEW.store_id AND NEW.step = ANY (p.order_steps)) THEN
      RAISE EXCEPTION 'orders: this store does not use the step %', NEW.step USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION orders_step_guard() FROM PUBLIC, db_app;
CREATE TRIGGER orders_step_guard BEFORE UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION orders_step_guard();

-- ------------------------------------------------------------------ serial numbers
-- One row per numbered unit. Optional: a variant may have none, or only some units numbered.
CREATE TABLE "product_serials" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "store_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "serial" TEXT NOT NULL,
    -- The delivery it came with (batch, date, purchase price).
    "receipt_id" UUID NOT NULL,
    -- False after a return that did not go back on the shelf.
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "product_serials_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "product_serials_format" CHECK ("serial" ~ '^[A-Z0-9][A-Z0-9._/-]{2,39}$')
);
CREATE UNIQUE INDEX "product_serials_store_id_serial_key" ON "product_serials"("store_id", "serial");
CREATE INDEX "product_serials_variant_id_idx" ON "product_serials"("variant_id");
CREATE INDEX "product_serials_receipt_id_idx" ON "product_serials"("receipt_id");
ALTER TABLE "product_serials" ADD CONSTRAINT "product_serials_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "product_serials" ADD CONSTRAINT "product_serials_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "product_serials" ADD CONSTRAINT "product_serials_receipt_id_fkey" FOREIGN KEY ("receipt_id") REFERENCES "stock_movements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Each time a unit was sold; returned_at ends it, then it may be sold again.
CREATE TABLE "serial_sales" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "store_id" UUID NOT NULL,
    "serial_id" UUID NOT NULL,
    "serial" TEXT NOT NULL,
    "sale_item_id" UUID NOT NULL,
    "sold_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "returned_at" TIMESTAMP(3),
    CONSTRAINT "serial_sales_pkey" PRIMARY KEY ("id")
);
-- One unit cannot be in two sales at once, whatever two tills do.
CREATE UNIQUE INDEX "serial_sales_open" ON "serial_sales"("serial_id") WHERE "returned_at" IS NULL;
CREATE INDEX "serial_sales_serial_id_idx" ON "serial_sales"("serial_id");
CREATE INDEX "serial_sales_sale_item_id_idx" ON "serial_sales"("sale_item_id");
CREATE INDEX "serial_sales_store_id_idx" ON "serial_sales"("store_id");
ALTER TABLE "serial_sales" ADD CONSTRAINT "serial_sales_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "serial_sales" ADD CONSTRAINT "serial_sales_serial_id_fkey" FOREIGN KEY ("serial_id") REFERENCES "product_serials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "serial_sales" ADD CONSTRAINT "serial_sales_sale_item_id_fkey" FOREIGN KEY ("sale_item_id") REFERENCES "sale_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE FUNCTION product_serials_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  m record;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF ROW(NEW.id, NEW.store_id, NEW.variant_id, NEW.serial, NEW.receipt_id, NEW.created_at) IS DISTINCT FROM ROW(OLD.id, OLD.store_id, OLD.variant_id, OLD.serial, OLD.receipt_id, OLD.created_at) THEN
      RAISE EXCEPTION 'product_serials: a serial number does not change' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  SELECT store_id, variant_id, kind, qty INTO m FROM stock_movements WHERE id = NEW.receipt_id;
  IF m.store_id IS DISTINCT FROM NEW.store_id OR m.variant_id IS DISTINCT FROM NEW.variant_id OR m.kind <> 'receipt' THEN
    RAISE EXCEPTION 'product_serials: the delivery is of another store or variant' USING ERRCODE = 'check_violation';
  END IF;
  -- Two requests for one delivery queue on the lock, so the count below is right.
  PERFORM pg_advisory_xact_lock(hashtextextended('serials:' || NEW.receipt_id::text, 0));
  IF (SELECT count(*) FROM product_serials WHERE receipt_id = NEW.receipt_id) >= m.qty THEN
    RAISE EXCEPTION 'product_serials: more numbers than pieces in the delivery' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER product_serials_guard BEFORE INSERT OR UPDATE ON product_serials FOR EACH ROW EXECUTE FUNCTION product_serials_guard();

CREATE FUNCTION serial_sales_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  s record;
  i record;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF ROW(NEW.id, NEW.store_id, NEW.serial_id, NEW.serial, NEW.sale_item_id, NEW.sold_at) IS DISTINCT FROM ROW(OLD.id, OLD.store_id, OLD.serial_id, OLD.serial, OLD.sale_item_id, OLD.sold_at) OR OLD.returned_at IS NOT NULL THEN
      RAISE EXCEPTION 'serial_sales: only a return is added, once' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  SELECT store_id, variant_id, serial, active INTO s FROM product_serials WHERE id = NEW.serial_id;
  SELECT store_id, variant_id, qty INTO i FROM sale_items WHERE id = NEW.sale_item_id FOR UPDATE;
  IF s.store_id IS DISTINCT FROM NEW.store_id OR i.store_id IS DISTINCT FROM NEW.store_id OR s.variant_id IS DISTINCT FROM i.variant_id
     OR s.serial <> NEW.serial OR NOT s.active THEN
    RAISE EXCEPTION 'serial_sales: the number does not belong to this line' USING ERRCODE = 'check_violation';
  END IF;
  IF (SELECT count(*) FROM serial_sales WHERE sale_item_id = NEW.sale_item_id) >= i.qty THEN
    RAISE EXCEPTION 'serial_sales: more numbers than pieces in the line' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER serial_sales_guard BEFORE INSERT OR UPDATE ON serial_sales FOR EACH ROW EXECUTE FUNCTION serial_sales_guard();
REVOKE ALL ON FUNCTION product_serials_guard(), serial_sales_guard() FROM PUBLIC, db_app;

REVOKE DELETE, TRUNCATE ON product_serials, serial_sales FROM db_app;
ALTER TABLE product_serials ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_serials_own ON product_serials FOR ALL
  USING (store_id = ANY (app_store_ids())) WITH CHECK (store_id = ANY (app_store_ids()));
ALTER TABLE serial_sales ENABLE ROW LEVEL SECURITY;
CREATE POLICY serial_sales_own ON serial_sales FOR ALL
  USING (store_id = ANY (app_store_ids())) WITH CHECK (store_id = ANY (app_store_ids()));
-- The buyer sees the numbers of their own purchases (F43).
CREATE POLICY serial_sales_buyer ON serial_sales FOR SELECT
  USING (EXISTS (SELECT 1 FROM sale_items i JOIN sales s ON s.id = i.sale_id WHERE i.id = sale_item_id AND s.customer_id = app_customer_id()));
