-- Stage 13: the till (POS), store staff and KPI (PRD F41, F42, F44).
--   * a store's own staff (seller, cashier, stockkeeper, manager, or roles the
--     owner makes) with a permission matrix; each person has a PIN (hash only);
--   * a till sale is one row in the same `sales` ledger (channel 'till'), its
--     stock leaves in the same transaction, the seller's KPI is fixed on the row,
--     and an idempotency key makes a double "Paid" one sale;
--   * returns now point at the SALE (online or till), so a till sale can be
--     returned at the counter with the same over-refund guard.

-- ---------------------------------------------------------------------------
-- Roles and staff
-- ---------------------------------------------------------------------------
CREATE TABLE "store_roles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "store_id" UUID NOT NULL,
    "key" TEXT,
    "name" TEXT NOT NULL,
    "can_sell" BOOLEAN NOT NULL DEFAULT false,
    "can_discount" BOOLEAN NOT NULL DEFAULT false,
    "discount_limit_pct" SMALLINT NOT NULL DEFAULT 0,
    "can_change_price" BOOLEAN NOT NULL DEFAULT false,
    "can_see_cost" BOOLEAN NOT NULL DEFAULT false,
    "can_receive" BOOLEAN NOT NULL DEFAULT false,
    "can_count" BOOLEAN NOT NULL DEFAULT false,
    "can_return" BOOLEAN NOT NULL DEFAULT false,
    "can_view_reports" BOOLEAN NOT NULL DEFAULT false,
    "can_manage_payroll" BOOLEAN NOT NULL DEFAULT false,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "store_roles_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "store_roles_key" CHECK ("key" IS NULL OR "key" IN ('seller', 'cashier', 'stockkeeper', 'manager')),
    CONSTRAINT "store_roles_name" CHECK (char_length("name") BETWEEN 1 AND 40),
    CONSTRAINT "store_roles_discount" CHECK ("discount_limit_pct" BETWEEN 0 AND 90 AND ("can_discount" OR "discount_limit_pct" = 0))
);
CREATE UNIQUE INDEX "store_roles_store_name" ON "store_roles"("store_id", "name");
CREATE UNIQUE INDEX "store_roles_store_key" ON "store_roles"("store_id", "key") WHERE "key" IS NOT NULL;
ALTER TABLE "store_roles" ADD CONSTRAINT "store_roles_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "store_staff" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "store_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "pin_hash" TEXT NOT NULL,
    "pin_failed" SMALLINT NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "pay_type" TEXT NOT NULL DEFAULT 'fixed',
    "base_salary_uzs" INTEGER NOT NULL DEFAULT 0,
    "kpi_percent" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "plan_uzs" BIGINT,
    "bonus_uzs" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "store_staff_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "store_staff_name" CHECK (char_length("name") BETWEEN 1 AND 80),
    CONSTRAINT "store_staff_phone" CHECK ("phone" IS NULL OR "phone" ~ '^\+998[0-9]{9}$'),
    CONSTRAINT "store_staff_pin" CHECK ("pin_hash" LIKE 'scrypt$%'),
    CONSTRAINT "store_staff_failed" CHECK ("pin_failed" BETWEEN 0 AND 100),
    CONSTRAINT "store_staff_pay" CHECK ("pay_type" IN ('fixed', 'kpi', 'both')),
    CONSTRAINT "store_staff_money" CHECK ("base_salary_uzs" BETWEEN 0 AND 1000000000 AND "kpi_percent" BETWEEN 0 AND 50 AND "bonus_uzs" BETWEEN 0 AND 1000000000 AND ("plan_uzs" IS NULL OR "plan_uzs" BETWEEN 1 AND 100000000000))
);
CREATE INDEX "store_staff_store_id_idx" ON "store_staff"("store_id");
ALTER TABLE "store_staff" ADD CONSTRAINT "store_staff_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "store_staff" ADD CONSTRAINT "store_staff_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "store_roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A person and their role belong to the same store; the store never changes.
CREATE FUNCTION store_staff_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.store_id <> OLD.store_id THEN
    RAISE EXCEPTION 'store_staff: the store does not change' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM store_roles r WHERE r.id = NEW.role_id AND r.store_id = NEW.store_id) THEN
    RAISE EXCEPTION 'store_staff: role of another store' USING ERRCODE = 'check_violation';
  END IF;
  NEW.updated_at := now() AT TIME ZONE 'UTC';
  RETURN NEW;
END $$;
CREATE TRIGGER store_staff_guard
  BEFORE INSERT OR UPDATE ON store_staff
  FOR EACH ROW EXECUTE FUNCTION store_staff_guard();

-- ---------------------------------------------------------------------------
-- The till writes into the one sales ledger
-- ---------------------------------------------------------------------------
ALTER TABLE "sales" ADD COLUMN "staff_id" UUID;
ALTER TABLE "sales" ADD COLUMN "kpi_percent" DECIMAL(5,2);
ALTER TABLE "sales" ADD COLUMN "kpi_uzs" INTEGER;
ALTER TABLE "sales" ADD CONSTRAINT "sales_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "store_staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- A till sale names its seller and an idempotency key; its KPI is fixed when it is made.
ALTER TABLE "sales" ADD CONSTRAINT "sales_till" CHECK ("channel" <> 'till' OR ("staff_id" IS NOT NULL AND "idem_key" IS NOT NULL AND "kpi_percent" IS NOT NULL));
ALTER TABLE "sales" ADD CONSTRAINT "sales_kpi" CHECK (("kpi_percent" IS NULL) = ("kpi_uzs" IS NULL) AND ("kpi_percent" IS NULL OR ("kpi_percent" BETWEEN 0 AND 50 AND "kpi_uzs" = floor("total_uzs" * "kpi_percent" / 100))));
CREATE INDEX "sales_staff_id_created_at_idx" ON "sales"("staff_id", "created_at");

-- The seller is of the same store (online sales have none).
CREATE OR REPLACE FUNCTION sales_staff_store() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.staff_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM store_staff s WHERE s.id = NEW.staff_id AND s.store_id = NEW.store_id) THEN
    RAISE EXCEPTION 'sales: seller of another store' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER sales_staff_store
  BEFORE INSERT ON sales
  FOR EACH ROW EXECUTE FUNCTION sales_staff_store();

-- The till may recognise a registered customer by phone; it learns only the id.
CREATE FUNCTION customer_by_phone(p_phone text) RETURNS uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT id FROM customers WHERE phone = p_phone AND disabled_at IS NULL
$$;
REVOKE ALL ON FUNCTION customer_by_phone(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION customer_by_phone(text) TO db_app;

-- ---------------------------------------------------------------------------
-- Returns point at the sale (online or till)
-- ---------------------------------------------------------------------------
ALTER TABLE "returns" ADD COLUMN "sale_id" UUID;
ALTER TABLE "returns" ADD COLUMN "staff_id" UUID;
UPDATE "returns" r SET "sale_id" = s."id" FROM "sales" s WHERE s."order_id" = r."order_id";
ALTER TABLE "returns" ALTER COLUMN "sale_id" SET NOT NULL;
ALTER TABLE "returns" ALTER COLUMN "order_id" DROP NOT NULL;
ALTER TABLE "returns" ALTER COLUMN "customer_id" DROP NOT NULL;
ALTER TABLE "returns" ADD CONSTRAINT "returns_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "returns" ADD CONSTRAINT "returns_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "store_staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "returns_sale_id_idx" ON "returns"("sale_id");
-- An online return has its order and customer; a till return has the person who took the goods back.
ALTER TABLE "returns" ADD CONSTRAINT "returns_kind" CHECK (("order_id" IS NOT NULL AND "customer_id" IS NOT NULL) OR ("order_id" IS NULL AND "staff_id" IS NOT NULL));
-- Card payments at the till go back through the card terminal.
ALTER TABLE "returns" DROP CONSTRAINT "returns_method";
ALTER TABLE "returns" ADD CONSTRAINT "returns_method" CHECK ("refund_method" IS NULL OR "refund_method" IN ('cash', 'provider', 'terminal'));

ALTER TABLE "return_items" ADD COLUMN "sale_item_id" UUID;
UPDATE "return_items" ri SET "sale_item_id" = si."id"
  FROM "returns" r, "order_items" oi, "sale_items" si
  WHERE r."id" = ri."return_id" AND oi."id" = ri."order_item_id" AND si."sale_id" = r."sale_id" AND si."variant_id" = oi."variant_id";
ALTER TABLE "return_items" ALTER COLUMN "sale_item_id" SET NOT NULL;
ALTER TABLE "return_items" ALTER COLUMN "order_item_id" DROP NOT NULL;
ALTER TABLE "return_items" ADD CONSTRAINT "return_items_sale_item_id_fkey" FOREIGN KEY ("sale_item_id") REFERENCES "sale_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "return_items_return_sale_line" ON "return_items"("return_id", "sale_item_id");
CREATE INDEX "return_items_sale_item_id_idx" ON "return_items"("sale_item_id");

CREATE OR REPLACE FUNCTION returns_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  o record;
  s record;
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- Two requests for one sale queue up here, so the money check at commit sees the other one.
    PERFORM pg_advisory_xact_lock(hashtextextended('returns:' || NEW.sale_id::text, 0));
    SELECT store_id, channel, order_id, customer_id, created_at INTO s FROM sales WHERE id = NEW.sale_id;
    IF NOT FOUND OR s.store_id <> NEW.store_id THEN
      RAISE EXCEPTION 'returns: sale of another store' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.order_id IS NOT NULL THEN
      SELECT store_id, customer_id, status, picked_up_at INTO o FROM orders WHERE id = NEW.order_id;
      IF NOT FOUND OR o.store_id <> NEW.store_id OR o.customer_id <> NEW.customer_id OR s.order_id IS DISTINCT FROM NEW.order_id THEN
        RAISE EXCEPTION 'returns: not this customer''s order in this store' USING ERRCODE = 'check_violation';
      END IF;
      IF o.status <> 'picked_up' OR o.picked_up_at IS NULL THEN
        RAISE EXCEPTION 'returns: only a collected order can be returned' USING ERRCODE = 'check_violation';
      END IF;
      IF (now() AT TIME ZONE 'UTC') > o.picked_up_at + make_interval(days => return_days(NEW.store_id)) THEN
        RAISE EXCEPTION 'returns: the return period is over' USING ERRCODE = 'check_violation';
      END IF;
    ELSE
      IF s.channel <> 'till' OR NEW.customer_id IS DISTINCT FROM s.customer_id THEN
        RAISE EXCEPTION 'returns: an online sale is returned through its order' USING ERRCODE = 'check_violation';
      END IF;
      IF (now() AT TIME ZONE 'UTC') > s.created_at + make_interval(days => return_days(NEW.store_id)) THEN
        RAISE EXCEPTION 'returns: the return period is over' USING ERRCODE = 'check_violation';
      END IF;
    END IF;
    IF NEW.status <> 'requested' OR NEW.refund_method IS NOT NULL OR NEW.decided_at IS NOT NULL THEN
      RAISE EXCEPTION 'returns: a return starts as requested' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF ROW(NEW.store_id, NEW.order_id, NEW.customer_id, NEW.sale_id, NEW.staff_id, NEW.reason, NEW.description, NEW.refund_uzs, NEW.created_at)
     IS DISTINCT FROM ROW(OLD.store_id, OLD.order_id, OLD.customer_id, OLD.sale_id, OLD.staff_id, OLD.reason, OLD.description, OLD.refund_uzs, OLD.created_at) THEN
    RAISE EXCEPTION 'returns: fixed fields cannot change' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.photo_id IS DISTINCT FROM OLD.photo_id AND (OLD.photo_id IS NOT NULL OR OLD.status <> 'requested') THEN
    RAISE EXCEPTION 'returns: the photo cannot change' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.status IN ('approved', 'refunded') AND (NEW.refund_method IS DISTINCT FROM OLD.refund_method OR NEW.restock IS DISTINCT FROM OLD.restock) THEN
    RAISE EXCEPTION 'returns: the decision cannot change' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.status <> OLD.status AND NOT (
       (OLD.status = 'requested' AND NEW.status IN ('approved', 'rejected', 'withdrawn', 'refunded'))
    OR (OLD.status = 'approved' AND NEW.status = 'refunded')
  ) THEN
    RAISE EXCEPTION 'returns: status % cannot become %', OLD.status, NEW.status USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.status IN ('rejected', 'withdrawn', 'refunded') AND ROW(NEW.*) IS DISTINCT FROM ROW(OLD.*) THEN
    RAISE EXCEPTION 'returns: a closed return does not change' USING ERRCODE = 'check_violation';
  END IF;
  NEW.updated_at := now() AT TIME ZONE 'UTC';
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION return_items_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  r record;
BEGIN
  SELECT store_id, order_id, sale_id, status INTO r FROM returns WHERE id = NEW.return_id;
  IF NOT FOUND OR r.status <> 'requested' THEN
    RAISE EXCEPTION 'return_items: lines are added only to a new request' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.store_id <> r.store_id
     OR NOT EXISTS (SELECT 1 FROM sale_items si WHERE si.id = NEW.sale_item_id AND si.sale_id = r.sale_id)
     OR (NEW.order_item_id IS NOT NULL AND NOT EXISTS (
          SELECT 1 FROM order_items oi JOIN sale_items si ON si.id = NEW.sale_item_id
          WHERE oi.id = NEW.order_item_id AND oi.order_id = r.order_id AND oi.variant_id = si.variant_id))
     OR (NEW.order_item_id IS NULL AND r.order_id IS NOT NULL) THEN
    RAISE EXCEPTION 'return_items: line of another sale' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

-- At commit, per sale: amount = its lines; no line back more than bought or for
-- more than it cost; all live returns within the sale total.
CREATE OR REPLACE FUNCTION returns_money_check() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_sale uuid;
  paid integer;
  given bigint;
BEGIN
  IF TG_TABLE_NAME = 'returns' THEN
    v_sale := NEW.sale_id;
  ELSE
    SELECT sale_id INTO v_sale FROM returns WHERE id = NEW.return_id;
  END IF;
  IF EXISTS (
    SELECT 1 FROM returns r
    WHERE r.sale_id = v_sale
      AND r.refund_uzs <> coalesce((SELECT sum(ri.amount_uzs) FROM return_items ri WHERE ri.return_id = r.id), -1)
  ) THEN
    RAISE EXCEPTION 'returns: the amount is not the sum of the lines' USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM sale_items si
    JOIN return_items ri ON ri.sale_item_id = si.id
    JOIN returns r ON r.id = ri.return_id AND r.status NOT IN ('rejected', 'withdrawn')
    WHERE si.sale_id = v_sale
    GROUP BY si.id, si.qty, si.line_uzs
    HAVING sum(ri.qty) > si.qty OR sum(ri.amount_uzs) > si.line_uzs
  ) THEN
    RAISE EXCEPTION 'returns: a line is returned more than it was bought' USING ERRCODE = 'check_violation';
  END IF;
  SELECT total_uzs INTO paid FROM sales WHERE id = v_sale;
  SELECT coalesce(sum(refund_uzs), 0) INTO given FROM returns WHERE sale_id = v_sale AND status NOT IN ('rejected', 'withdrawn');
  IF paid IS NULL OR given > paid THEN
    RAISE EXCEPTION 'returns: more money back than was paid' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END $$;

-- ---------------------------------------------------------------------------
-- Rights and row-level security
-- ---------------------------------------------------------------------------
REVOKE TRUNCATE ON store_roles, store_staff FROM db_app;
REVOKE DELETE ON store_staff FROM db_app;

ALTER TABLE store_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY store_roles_all ON store_roles FOR ALL
  USING (app_is_staff() OR store_id = ANY (app_store_ids()))
  WITH CHECK (store_id = ANY (app_store_ids()));

-- Salaries and PIN hashes: only the store itself (the mall does not see payroll).
ALTER TABLE store_staff ENABLE ROW LEVEL SECURITY;
CREATE POLICY store_staff_all ON store_staff FOR ALL
  USING (store_id = ANY (app_store_ids()))
  WITH CHECK (store_id = ANY (app_store_ids()));

-- Till returns are written by the store; online ones by the customer (Stage 12).
DROP POLICY returns_insert ON returns;
CREATE POLICY returns_insert ON returns FOR INSERT
  WITH CHECK (
    (order_id IS NOT NULL AND customer_id = app_customer_id())
    OR (order_id IS NULL AND store_id = ANY (app_store_ids()))
  );
DROP POLICY return_items_insert ON return_items;
CREATE POLICY return_items_insert ON return_items FOR INSERT
  WITH CHECK (EXISTS (
    SELECT 1 FROM returns r WHERE r.id = return_id
      AND ((r.order_id IS NOT NULL AND r.customer_id = app_customer_id()) OR (r.order_id IS NULL AND r.store_id = ANY (app_store_ids())))
  ));
