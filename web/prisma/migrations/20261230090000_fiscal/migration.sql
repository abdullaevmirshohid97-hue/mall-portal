-- Stage 11 (F21, F30): automatic fiscal receipts for online payments.
--   * products carry the fields a receipt needs: MXIK (exists), package code, VAT rate;
--   * an order line keeps a copy of them (the product may change later);
--   * fiscal_receipts is the outbox: one row per paid order payment. Payme makes the
--     receipt itself from the "detail" we answer with; Click gets the lines from our
--     worker (ofd_data/submit_items) with retries; ATMOS is marked "manual" until its
--     format is confirmed in the sandbox (#92).

ALTER TABLE "products" ADD COLUMN "package_code" TEXT;
ALTER TABLE "products" ADD COLUMN "vat_percent" SMALLINT;
ALTER TABLE "products" ADD CONSTRAINT "products_package_code" CHECK ("package_code" IS NULL OR "package_code" ~ '^[0-9]{1,20}$');
ALTER TABLE "products" ADD CONSTRAINT "products_vat_percent" CHECK ("vat_percent" IS NULL OR "vat_percent" BETWEEN 0 AND 30);
ALTER TABLE "products" ADD CONSTRAINT "products_mxik" CHECK ("mxik" IS NULL OR "mxik" ~ '^[0-9]{17}$') NOT VALID;

ALTER TABLE "order_items" ADD COLUMN "mxik" TEXT;
ALTER TABLE "order_items" ADD COLUMN "package_code" TEXT;
ALTER TABLE "order_items" ADD COLUMN "vat_percent" SMALLINT;

CREATE OR REPLACE FUNCTION order_items_guard() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF current_user = 'db_app' THEN
      RAISE EXCEPTION 'order_items: lines are not deleted' USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF ROW(NEW.order_id, NEW.store_id, NEW.product_id, NEW.variant_id, NEW.title, NEW.variant_label, NEW.unit_price_uzs, NEW.qty, NEW.line_uzs, NEW.mxik, NEW.package_code, NEW.vat_percent)
       IS DISTINCT FROM ROW(OLD.order_id, OLD.store_id, OLD.product_id, OLD.variant_id, OLD.title, OLD.variant_label, OLD.unit_price_uzs, OLD.qty, OLD.line_uzs, OLD.mxik, OLD.package_code, OLD.vat_percent) THEN
      RAISE EXCEPTION 'order_items: lines are fixed' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.store_id <> (SELECT store_id FROM orders WHERE id = NEW.order_id)
     OR NEW.store_id <> (SELECT store_id FROM product_variants WHERE id = NEW.variant_id)
     OR NEW.product_id <> (SELECT product_id FROM product_variants WHERE id = NEW.variant_id) THEN
    RAISE EXCEPTION 'order_items: line of another store or product' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TABLE "fiscal_receipts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "store_id" UUID NOT NULL,
    "payment_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "provider" "payment_provider" NOT NULL,
    -- provider: Payme issues it from our "detail"; queued/sent/issued: our worker (Click);
    -- failed: retries used up; manual: the store issues it in its own cash register.
    "status" TEXT NOT NULL,
    "items" JSONB NOT NULL,
    "total_tiyin" BIGINT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "next_attempt_at" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
    "last_error" TEXT,
    "receipt_url" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
    CONSTRAINT "fiscal_receipts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fiscal_receipts_status" CHECK ("status" IN ('provider', 'queued', 'sent', 'issued', 'failed', 'manual')),
    CONSTRAINT "fiscal_receipts_total" CHECK ("total_tiyin" > 0),
    CONSTRAINT "fiscal_receipts_attempts" CHECK ("attempts" BETWEEN 0 AND 100),
    CONSTRAINT "fiscal_receipts_url" CHECK ("receipt_url" IS NULL OR "receipt_url" ~ '^https://')
);
CREATE UNIQUE INDEX "fiscal_receipts_payment_id_key" ON "fiscal_receipts"("payment_id");
CREATE INDEX "fiscal_receipts_due" ON "fiscal_receipts"("next_attempt_at") WHERE "status" IN ('queued', 'sent');
CREATE INDEX "fiscal_receipts_store_created" ON "fiscal_receipts"("store_id", "created_at");
ALTER TABLE "fiscal_receipts" ADD CONSTRAINT "fiscal_receipts_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fiscal_receipts" ADD CONSTRAINT "fiscal_receipts_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fiscal_receipts" ADD CONSTRAINT "fiscal_receipts_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- What was sent to the tax system never changes; only the delivery state moves.
CREATE FUNCTION fiscal_receipts_guard() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF ROW(NEW.store_id, NEW.payment_id, NEW.order_id, NEW.provider, NEW.items, NEW.total_tiyin)
     IS DISTINCT FROM ROW(OLD.store_id, OLD.payment_id, OLD.order_id, OLD.provider, OLD.items, OLD.total_tiyin) THEN
    RAISE EXCEPTION 'fiscal_receipts: receipt lines are fixed' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.status IN ('issued', 'provider') AND NEW.status <> OLD.status THEN
    RAISE EXCEPTION 'fiscal_receipts: an issued receipt stays issued' USING ERRCODE = 'check_violation';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER fiscal_receipts_guard BEFORE UPDATE ON fiscal_receipts
  FOR EACH ROW EXECUTE FUNCTION fiscal_receipts_guard();

REVOKE DELETE, TRUNCATE ON fiscal_receipts FROM db_app;
ALTER TABLE fiscal_receipts ENABLE ROW LEVEL SECURITY;
CREATE POLICY fiscal_receipts_read ON fiscal_receipts FOR SELECT
  USING (
    app_is_staff() OR store_id = ANY (app_store_ids())
    OR EXISTS (SELECT 1 FROM orders o WHERE o.id = order_id AND o.customer_id = app_customer_id())
  );
CREATE POLICY fiscal_receipts_write ON fiscal_receipts FOR INSERT
  WITH CHECK (store_id = ANY (app_store_ids()));
CREATE POLICY fiscal_receipts_update ON fiscal_receipts FOR UPDATE
  USING (app_is_staff() OR store_id = ANY (app_store_ids()))
  WITH CHECK (app_is_staff() OR store_id = ANY (app_store_ids()));
