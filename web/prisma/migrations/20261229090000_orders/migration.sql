-- Stage 10: customers, orders and the one sales ledger (PRD F23, F26, F32, #37).
--   * customers sign in on the site with a phone number and a one-time code;
--   * an order belongs to one store and one customer; its stock is reserved;
--   * every completed sale (online now, the till in Stage 13) is one row in
--     `sales` with its lines in `sale_items`: reports read only these.

-- The signed-in customer of this request (set by src/server/db.ts), like app_user_id().
CREATE FUNCTION app_customer_id() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.customer_id', true), '')::uuid $$;

-- ---------------------------------------------------------------------------
-- Customers, codes and sessions. Codes and sessions are reached only by the
-- server (like Better Auth's tables); a customer row only through the functions.
-- ---------------------------------------------------------------------------
CREATE TABLE "customers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "phone" TEXT NOT NULL,
    "name" TEXT,
    "consent_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_login_at" TIMESTAMP(3),
    "disabled_at" TIMESTAMP(3),
    CONSTRAINT "customers_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "customers_phone_format" CHECK ("phone" ~ '^\+998[0-9]{9}$'),
    CONSTRAINT "customers_name_len" CHECK ("name" IS NULL OR char_length("name") BETWEEN 1 AND 80)
);
CREATE UNIQUE INDEX "customers_phone_key" ON "customers"("phone");

CREATE TABLE "customer_otps" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "phone" TEXT NOT NULL,
    "code_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "consumed_at" TIMESTAMP(3),
    "ip" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "customer_otps_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "customer_otps_attempts" CHECK ("attempts" BETWEEN 0 AND 5)
);
CREATE INDEX "customer_otps_phone_created_at_idx" ON "customer_otps"("phone", "created_at");
CREATE INDEX "customer_otps_ip_created_at_idx" ON "customer_otps"("ip", "created_at");

CREATE TABLE "customer_sessions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "customer_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "ip" TEXT,
    "user_agent" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "customer_sessions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "customer_sessions_token_hash_key" ON "customer_sessions"("token_hash");
CREATE INDEX "customer_sessions_customer_id_idx" ON "customer_sessions"("customer_id");
ALTER TABLE "customer_sessions" ADD CONSTRAINT "customer_sessions_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Sign-in after a correct code: the customer row is made on the first sign-in.
CREATE FUNCTION customer_sign_in(p_phone text) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  cid uuid;
BEGIN
  INSERT INTO customers (phone, consent_at, last_login_at) VALUES (p_phone, now(), now())
  ON CONFLICT (phone) DO UPDATE SET last_login_at = now()
  RETURNING id INTO cid;
  IF (SELECT disabled_at FROM customers WHERE id = cid) IS NOT NULL THEN
    RETURN NULL;
  END IF;
  RETURN cid;
END $$;
REVOKE ALL ON FUNCTION customer_sign_in(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION customer_sign_in(text) TO db_app;

-- ---------------------------------------------------------------------------
-- Orders
-- ---------------------------------------------------------------------------
CREATE TABLE "orders" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "number" TEXT NOT NULL,
    "store_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "status" TEXT NOT NULL,
    "fulfilment" TEXT NOT NULL DEFAULT 'pickup',
    "pay_mode" TEXT NOT NULL,
    "provider" "payment_provider",
    "contact_name" TEXT NOT NULL,
    "contact_phone" TEXT NOT NULL,
    "delivery_address" TEXT,
    "note" TEXT,
    "subtotal_uzs" INTEGER NOT NULL,
    "discount_uzs" INTEGER NOT NULL DEFAULT 0,
    "total_uzs" INTEGER NOT NULL,
    "promo_code_id" UUID,
    "reserved_until" TIMESTAMP(3) NOT NULL,
    "paid_at" TIMESTAMP(3),
    "ready_at" TIMESTAMP(3),
    "picked_up_at" TIMESTAMP(3),
    "cancelled_at" TIMESTAMP(3),
    "cancel_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "orders_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "orders_status" CHECK ("status" IN ('pending_payment', 'new', 'ready', 'picked_up', 'cancelled')),
    CONSTRAINT "orders_fulfilment" CHECK ("fulfilment" IN ('pickup', 'delivery')),
    CONSTRAINT "orders_pay_mode" CHECK ("pay_mode" IN ('online', 'on_pickup')),
    CONSTRAINT "orders_provider" CHECK (("pay_mode" = 'online') = ("provider" IS NOT NULL)),
    CONSTRAINT "orders_delivery" CHECK ("fulfilment" = 'pickup' OR char_length(coalesce("delivery_address", '')) BETWEEN 5 AND 300),
    CONSTRAINT "orders_number" CHECK ("number" ~ '^[0-9A-Z]{4}-[0-9A-Z]{4}$'),
    CONSTRAINT "orders_contact" CHECK (char_length("contact_name") BETWEEN 1 AND 80 AND "contact_phone" ~ '^\+998[0-9]{9}$'),
    CONSTRAINT "orders_note" CHECK ("note" IS NULL OR char_length("note") <= 500),
    CONSTRAINT "orders_money" CHECK ("subtotal_uzs" > 0 AND "discount_uzs" >= 0 AND "discount_uzs" < "subtotal_uzs" AND "total_uzs" = "subtotal_uzs" - "discount_uzs" AND "total_uzs" <= 100000000),
    CONSTRAINT "orders_paid" CHECK ("pay_mode" = 'on_pickup' OR "status" IN ('pending_payment', 'cancelled') OR "paid_at" IS NOT NULL)
);
CREATE UNIQUE INDEX "orders_number_key" ON "orders"("number");
CREATE INDEX "orders_store_id_status_created_at_idx" ON "orders"("store_id", "status", "created_at");
CREATE INDEX "orders_customer_id_created_at_idx" ON "orders"("customer_id", "created_at");
CREATE INDEX "orders_status_reserved_until_idx" ON "orders"("status", "reserved_until");
ALTER TABLE "orders" ADD CONSTRAINT "orders_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "orders" ADD CONSTRAINT "orders_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "orders" ADD CONSTRAINT "orders_promo_code_id_fkey" FOREIGN KEY ("promo_code_id") REFERENCES "promo_codes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "order_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "order_id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "variant_label" TEXT,
    "unit_price_uzs" INTEGER NOT NULL,
    "qty" INTEGER NOT NULL,
    "line_uzs" INTEGER NOT NULL,
    "reserved" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "order_items_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "order_items_money" CHECK ("unit_price_uzs" > 0 AND "qty" BETWEEN 1 AND 100 AND "line_uzs" = "unit_price_uzs" * "qty"),
    CONSTRAINT "order_items_title" CHECK (char_length("title") BETWEEN 1 AND 200)
);
CREATE INDEX "order_items_order_id_idx" ON "order_items"("order_id");
CREATE UNIQUE INDEX "order_items_order_variant" ON "order_items"("order_id", "variant_id");
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A payment for an order points at a real order of the same store.
ALTER TABLE "payments" ADD CONSTRAINT "payments_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "payments" ADD CONSTRAINT "payments_order_needed" CHECK ("purpose" <> 'order' OR "order_id" IS NOT NULL);

-- Status moves forward only; money, owner and store never change after the order is made.
CREATE FUNCTION orders_guard() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status NOT IN ('pending_payment', 'new') THEN
      RAISE EXCEPTION 'orders: a new order starts as pending_payment or new' USING ERRCODE = 'check_violation';
    END IF;
    IF (NEW.pay_mode = 'online') <> (NEW.status = 'pending_payment') THEN
      RAISE EXCEPTION 'orders: online orders start unpaid, pay-at-pickup orders start new' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.store_id <> OLD.store_id OR NEW.customer_id <> OLD.customer_id OR NEW.number <> OLD.number
     OR NEW.subtotal_uzs <> OLD.subtotal_uzs OR NEW.discount_uzs <> OLD.discount_uzs OR NEW.total_uzs <> OLD.total_uzs
     OR NEW.pay_mode <> OLD.pay_mode OR NEW.provider IS DISTINCT FROM OLD.provider OR NEW.fulfilment <> OLD.fulfilment
     OR NEW.promo_code_id IS DISTINCT FROM OLD.promo_code_id OR NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'orders: fixed fields cannot change' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.status <> OLD.status AND NOT (
       (OLD.status = 'pending_payment' AND NEW.status IN ('new', 'cancelled'))
    OR (OLD.status = 'new' AND NEW.status IN ('ready', 'cancelled'))
    OR (OLD.status = 'ready' AND NEW.status IN ('picked_up', 'cancelled'))
  ) THEN
    RAISE EXCEPTION 'orders: status % cannot become %', OLD.status, NEW.status USING ERRCODE = 'check_violation';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER orders_guard
  BEFORE INSERT OR UPDATE ON orders
  FOR EACH ROW EXECUTE FUNCTION orders_guard();

-- Lines belong to the order's store and do not change after the order is made
-- (only the "reserved" mark, which the server clears when it releases stock).
CREATE FUNCTION order_items_guard() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF current_user = 'db_app' THEN
      RAISE EXCEPTION 'order_items: lines are not deleted' USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF ROW(NEW.order_id, NEW.store_id, NEW.product_id, NEW.variant_id, NEW.title, NEW.variant_label, NEW.unit_price_uzs, NEW.qty, NEW.line_uzs)
       IS DISTINCT FROM ROW(OLD.order_id, OLD.store_id, OLD.product_id, OLD.variant_id, OLD.title, OLD.variant_label, OLD.unit_price_uzs, OLD.qty, OLD.line_uzs) THEN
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
CREATE TRIGGER order_items_guard
  BEFORE INSERT OR UPDATE OR DELETE ON order_items
  FOR EACH ROW EXECUTE FUNCTION order_items_guard();

-- ---------------------------------------------------------------------------
-- The sales ledger: one row per completed sale, from any channel.
-- ---------------------------------------------------------------------------
CREATE TABLE "sales" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "seq" BIGINT GENERATED ALWAYS AS IDENTITY,
    "store_id" UUID NOT NULL,
    "channel" TEXT NOT NULL,
    "order_id" UUID,
    "customer_id" UUID,
    "seller_id" TEXT,
    "payment_method" TEXT NOT NULL,
    "subtotal_uzs" INTEGER NOT NULL,
    "discount_uzs" INTEGER NOT NULL DEFAULT 0,
    "total_uzs" INTEGER NOT NULL,
    "promo_code_id" UUID,
    "idem_key" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "sales_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "sales_channel" CHECK ("channel" IN ('online', 'till')),
    CONSTRAINT "sales_method" CHECK ("payment_method" IN ('payme', 'click', 'atmos', 'cash', 'uzcard', 'humo', 'visa', 'mastercard', 'click_qr', 'payme_qr')),
    CONSTRAINT "sales_money" CHECK ("subtotal_uzs" > 0 AND "discount_uzs" >= 0 AND "discount_uzs" < "subtotal_uzs" AND "total_uzs" = "subtotal_uzs" - "discount_uzs"),
    CONSTRAINT "sales_online_order" CHECK ("channel" <> 'online' OR "order_id" IS NOT NULL),
    CONSTRAINT "sales_idem" CHECK ("idem_key" IS NULL OR char_length("idem_key") BETWEEN 8 AND 80)
);
CREATE UNIQUE INDEX "sales_seq_key" ON "sales"("seq");
CREATE UNIQUE INDEX "sales_order_id_key" ON "sales"("order_id");
CREATE UNIQUE INDEX "sales_store_idem_key" ON "sales"("store_id", "idem_key") WHERE "idem_key" IS NOT NULL;
CREATE INDEX "sales_store_id_created_at_idx" ON "sales"("store_id", "created_at");
CREATE INDEX "sales_customer_id_idx" ON "sales"("customer_id");
ALTER TABLE "sales" ADD CONSTRAINT "sales_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "sales" ADD CONSTRAINT "sales_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "sales" ADD CONSTRAINT "sales_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "sales" ADD CONSTRAINT "sales_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "sales" ADD CONSTRAINT "sales_promo_code_id_fkey" FOREIGN KEY ("promo_code_id") REFERENCES "promo_codes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "sale_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "sale_id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "variant_label" TEXT,
    "unit_price_uzs" INTEGER NOT NULL,
    "qty" INTEGER NOT NULL,
    "line_uzs" INTEGER NOT NULL,
    CONSTRAINT "sale_items_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "sale_items_money" CHECK ("unit_price_uzs" > 0 AND "qty" BETWEEN 1 AND 10000 AND "line_uzs" = "unit_price_uzs" * "qty")
);
CREATE INDEX "sale_items_sale_id_idx" ON "sale_items"("sale_id");
CREATE INDEX "sale_items_store_id_idx" ON "sale_items"("store_id");
CREATE INDEX "sale_items_variant_id_idx" ON "sale_items"("variant_id");
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A sale line belongs to the sale's store.
CREATE FUNCTION sale_items_store() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.store_id <> (SELECT store_id FROM sales WHERE id = NEW.sale_id)
     OR NEW.store_id <> (SELECT store_id FROM product_variants WHERE id = NEW.variant_id) THEN
    RAISE EXCEPTION 'sale_items: line of another store' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER sale_items_store
  BEFORE INSERT ON sale_items
  FOR EACH ROW EXECUTE FUNCTION sale_items_store();

-- Visitors: in/low/out for every live variant of a live store's products (one call per store page).
CREATE FUNCTION store_variant_availability(p_store uuid)
  RETURNS TABLE (product_id uuid, variant_id uuid, is_default boolean, size text, color text, price_uzs integer, state text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT v.product_id, v.id, v.is_default, v.size, v.color, v.price_uzs,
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
  WHERE p.store_id = p_store AND NOT v.archived AND p.status = 'published' AND s.status = 'published'
  ORDER BY v.product_id, v.is_default DESC, v.position, v.created_at
$$;

-- ---------------------------------------------------------------------------
-- Rights and row-level security
-- ---------------------------------------------------------------------------
REVOKE DELETE, TRUNCATE ON orders, order_items FROM db_app;
REVOKE UPDATE, DELETE, TRUNCATE ON sales, sale_items FROM db_app;
REVOKE INSERT, DELETE, TRUNCATE ON customers FROM db_app;

ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
-- A customer sees themself; a store sees the customers of its own orders; the mall sees all.
CREATE POLICY customers_read ON customers FOR SELECT
  USING (
    app_is_staff()
    OR id = app_customer_id()
    OR EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = customers.id AND o.store_id = ANY (app_store_ids()))
  );
CREATE POLICY customers_update ON customers FOR UPDATE
  USING (id = app_customer_id()) WITH CHECK (id = app_customer_id());

ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY orders_read ON orders FOR SELECT
  USING (app_is_staff() OR store_id = ANY (app_store_ids()) OR customer_id = app_customer_id());
CREATE POLICY orders_write ON orders FOR INSERT
  WITH CHECK (store_id = ANY (app_store_ids()));
CREATE POLICY orders_update ON orders FOR UPDATE
  USING (app_is_staff() OR store_id = ANY (app_store_ids()))
  WITH CHECK (app_is_staff() OR store_id = ANY (app_store_ids()));

ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY order_items_read ON order_items FOR SELECT
  USING (
    app_is_staff() OR store_id = ANY (app_store_ids())
    OR EXISTS (SELECT 1 FROM orders o WHERE o.id = order_id AND o.customer_id = app_customer_id())
  );
CREATE POLICY order_items_write ON order_items FOR INSERT
  WITH CHECK (store_id = ANY (app_store_ids()));
CREATE POLICY order_items_update ON order_items FOR UPDATE
  USING (store_id = ANY (app_store_ids())) WITH CHECK (store_id = ANY (app_store_ids()));

ALTER TABLE sales ENABLE ROW LEVEL SECURITY;
CREATE POLICY sales_read ON sales FOR SELECT
  USING (app_is_staff() OR store_id = ANY (app_store_ids()) OR customer_id = app_customer_id());
CREATE POLICY sales_write ON sales FOR INSERT
  WITH CHECK (store_id = ANY (app_store_ids()));

ALTER TABLE sale_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY sale_items_read ON sale_items FOR SELECT
  USING (
    app_is_staff() OR store_id = ANY (app_store_ids())
    OR EXISTS (SELECT 1 FROM sales s WHERE s.id = sale_id AND s.customer_id = app_customer_id())
  );
CREATE POLICY sale_items_write ON sale_items FOR INSERT
  WITH CHECK (store_id = ANY (app_store_ids()));
