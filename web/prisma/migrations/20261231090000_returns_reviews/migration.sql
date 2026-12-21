-- Stage 12: returns and reviews (PRD F24, F25).
--   * the mall sets one minimum return rule; a store may only extend it;
--   * a customer asks to return lines of an order they collected, within the
--     rule's days; the store accepts the goods and gives the money back
--     (cash at the counter, or the provider for a whole online order);
--   * the database makes sure no order gives back more than was paid and no
--     line is returned more times than it was bought;
--   * only the customer who collected an order may rate the store for it.
-- Times in these tables are UTC without a zone (like the rest of the schema),
-- so the triggers compare with now() AT TIME ZONE 'UTC'.

-- ---------------------------------------------------------------------------
-- Return rules
-- ---------------------------------------------------------------------------
CREATE TABLE "return_policies" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "store_id" UUID,
    "days" SMALLINT NOT NULL,
    "terms" JSONB NOT NULL DEFAULT '{}',
    "updated_by" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "return_policies_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "return_policies_days" CHECK ("days" BETWEEN 0 AND 365),
    CONSTRAINT "return_policies_terms" CHECK (jsonb_typeof("terms") = 'object' AND octet_length("terms"::text) <= 8000)
);
CREATE UNIQUE INDEX "return_policies_store_id_key" ON "return_policies"("store_id");
-- Only one mall row (store_id NULL).
CREATE UNIQUE INDEX "return_policies_one_mall" ON "return_policies"((true)) WHERE "store_id" IS NULL;
ALTER TABLE "return_policies" ADD CONSTRAINT "return_policies_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ASSUMPTION (#93): 10 days, the consumer-law exchange period for non-food goods; the mall may change it.
INSERT INTO "return_policies" ("store_id", "days", "terms") VALUES (NULL, 10, '{}');

-- Days a customer of this store has: the mall minimum or the store's longer rule.
CREATE FUNCTION return_days(p_store uuid) RETURNS integer
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT greatest(
    coalesce((SELECT days FROM return_policies WHERE store_id IS NULL), 0),
    coalesce((SELECT days FROM return_policies WHERE store_id = p_store), 0)
  )::integer
$$;
REVOKE ALL ON FUNCTION return_days(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION return_days(uuid) TO db_app;

-- A store rule never goes below the mall minimum; the mall row is never deleted.
CREATE FUNCTION return_policies_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.store_id IS NULL THEN
      RAISE EXCEPTION 'return_policies: the mall rule is not deleted' USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.store_id IS DISTINCT FROM OLD.store_id THEN
    RAISE EXCEPTION 'return_policies: the owner of a rule does not change' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.store_id IS NOT NULL AND NEW.days < (SELECT days FROM return_policies WHERE store_id IS NULL) THEN
    RAISE EXCEPTION 'return_policies: a store rule cannot be shorter than the mall minimum' USING ERRCODE = 'check_violation';
  END IF;
  NEW.updated_at := now() AT TIME ZONE 'UTC';
  RETURN NEW;
END $$;
CREATE TRIGGER return_policies_guard
  BEFORE INSERT OR UPDATE OR DELETE ON return_policies
  FOR EACH ROW EXECUTE FUNCTION return_policies_guard();

-- ---------------------------------------------------------------------------
-- Returns
-- ---------------------------------------------------------------------------
CREATE TABLE "returns" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "store_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'requested',
    "reason" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "photo_id" UUID,
    "refund_uzs" INTEGER NOT NULL,
    "refund_method" TEXT,
    "restock" BOOLEAN,
    "decision_note" TEXT,
    "decided_by" TEXT,
    "decided_at" TIMESTAMP(3),
    "refunded_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "returns_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "returns_status" CHECK ("status" IN ('requested', 'approved', 'rejected', 'refunded', 'withdrawn')),
    CONSTRAINT "returns_reason" CHECK ("reason" IN ('disliked', 'size', 'defect', 'other')),
    CONSTRAINT "returns_description" CHECK (char_length("description") BETWEEN 10 AND 1000),
    CONSTRAINT "returns_refund" CHECK ("refund_uzs" > 0 AND "refund_uzs" <= 100000000),
    CONSTRAINT "returns_method" CHECK ("refund_method" IS NULL OR "refund_method" IN ('cash', 'provider')),
    -- Accepted returns say how the money goes back and whether the goods go back on the shelf.
    CONSTRAINT "returns_decided" CHECK (("status" IN ('approved', 'refunded')) = ("refund_method" IS NOT NULL AND "restock" IS NOT NULL)),
    CONSTRAINT "returns_refunded_at" CHECK (("status" = 'refunded') = ("refunded_at" IS NOT NULL)),
    CONSTRAINT "returns_note" CHECK ("decision_note" IS NULL OR char_length("decision_note") <= 300),
    CONSTRAINT "returns_rejected_note" CHECK ("status" <> 'rejected' OR char_length(coalesce("decision_note", '')) >= 3)
);
CREATE INDEX "returns_store_id_status_created_at_idx" ON "returns"("store_id", "status", "created_at");
CREATE INDEX "returns_order_id_idx" ON "returns"("order_id");
CREATE INDEX "returns_customer_id_created_at_idx" ON "returns"("customer_id", "created_at");
ALTER TABLE "returns" ADD CONSTRAINT "returns_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "returns" ADD CONSTRAINT "returns_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "returns" ADD CONSTRAINT "returns_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "return_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "return_id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "order_item_id" UUID NOT NULL,
    "qty" INTEGER NOT NULL,
    "amount_uzs" INTEGER NOT NULL,
    CONSTRAINT "return_items_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "return_items_qty" CHECK ("qty" BETWEEN 1 AND 100),
    CONSTRAINT "return_items_amount" CHECK ("amount_uzs" >= 0)
);
CREATE UNIQUE INDEX "return_items_return_line" ON "return_items"("return_id", "order_item_id");
CREATE INDEX "return_items_order_item_id_idx" ON "return_items"("order_item_id");
ALTER TABLE "return_items" ADD CONSTRAINT "return_items_return_id_fkey" FOREIGN KEY ("return_id") REFERENCES "returns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "return_items" ADD CONSTRAINT "return_items_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "return_items" ADD CONSTRAINT "return_items_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "order_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A new return: the customer's own collected order, of the same store, within the rule's days.
-- Status moves forward only; who, what and how much never change.
CREATE FUNCTION returns_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  o record;
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- Two requests for one order queue up here, so the money check at commit sees the other one.
    PERFORM pg_advisory_xact_lock(hashtextextended('returns:' || NEW.order_id::text, 0));
    SELECT store_id, customer_id, status, picked_up_at INTO o FROM orders WHERE id = NEW.order_id;
    IF NOT FOUND OR o.store_id <> NEW.store_id OR o.customer_id <> NEW.customer_id THEN
      RAISE EXCEPTION 'returns: not this customer''s order in this store' USING ERRCODE = 'check_violation';
    END IF;
    IF o.status <> 'picked_up' OR o.picked_up_at IS NULL THEN
      RAISE EXCEPTION 'returns: only a collected order can be returned' USING ERRCODE = 'check_violation';
    END IF;
    IF (now() AT TIME ZONE 'UTC') > o.picked_up_at + make_interval(days => return_days(NEW.store_id)) THEN
      RAISE EXCEPTION 'returns: the return period is over' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.status <> 'requested' OR NEW.refund_method IS NOT NULL OR NEW.decided_at IS NOT NULL THEN
      RAISE EXCEPTION 'returns: a return starts as requested' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF ROW(NEW.store_id, NEW.order_id, NEW.customer_id, NEW.reason, NEW.description, NEW.refund_uzs, NEW.created_at)
     IS DISTINCT FROM ROW(OLD.store_id, OLD.order_id, OLD.customer_id, OLD.reason, OLD.description, OLD.refund_uzs, OLD.created_at) THEN
    RAISE EXCEPTION 'returns: fixed fields cannot change' USING ERRCODE = 'check_violation';
  END IF;
  -- The photo is attached once, right after the request is made.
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
CREATE TRIGGER returns_guard
  BEFORE INSERT OR UPDATE ON returns
  FOR EACH ROW EXECUTE FUNCTION returns_guard();

-- Lines are written with their return, from the same order and store; never changed.
CREATE FUNCTION return_items_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  r record;
BEGIN
  SELECT store_id, order_id, status INTO r FROM returns WHERE id = NEW.return_id;
  IF NOT FOUND OR r.status <> 'requested' THEN
    RAISE EXCEPTION 'return_items: lines are added only to a new request' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.store_id <> r.store_id
     OR NOT EXISTS (SELECT 1 FROM order_items oi WHERE oi.id = NEW.order_item_id AND oi.order_id = r.order_id) THEN
    RAISE EXCEPTION 'return_items: line of another order' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER return_items_guard
  BEFORE INSERT ON return_items
  FOR EACH ROW EXECUTE FUNCTION return_items_guard();

-- At commit, for the order of a changed return:
--   * a return's amount is the sum of its lines;
--   * no line goes back more times than it was bought, nor for more than it cost;
--   * all live returns together never pass what was paid (the sale's total).
CREATE FUNCTION returns_money_check() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_order uuid;
  paid integer;
  given bigint;
BEGIN
  IF TG_TABLE_NAME = 'returns' THEN
    v_order := NEW.order_id;
  ELSE
    SELECT order_id INTO v_order FROM returns WHERE id = NEW.return_id;
  END IF;
  IF EXISTS (
    SELECT 1 FROM returns r
    WHERE r.order_id = v_order
      AND r.refund_uzs <> coalesce((SELECT sum(ri.amount_uzs) FROM return_items ri WHERE ri.return_id = r.id), -1)
  ) THEN
    RAISE EXCEPTION 'returns: the amount is not the sum of the lines' USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM order_items oi
    JOIN return_items ri ON ri.order_item_id = oi.id
    JOIN returns r ON r.id = ri.return_id AND r.status NOT IN ('rejected', 'withdrawn')
    WHERE oi.order_id = v_order
    GROUP BY oi.id, oi.qty, oi.line_uzs
    HAVING sum(ri.qty) > oi.qty OR sum(ri.amount_uzs) > oi.line_uzs
  ) THEN
    RAISE EXCEPTION 'returns: a line is returned more than it was bought' USING ERRCODE = 'check_violation';
  END IF;
  SELECT total_uzs INTO paid FROM sales WHERE order_id = v_order;
  SELECT coalesce(sum(refund_uzs), 0) INTO given FROM returns WHERE order_id = v_order AND status NOT IN ('rejected', 'withdrawn');
  IF paid IS NULL OR given > paid THEN
    RAISE EXCEPTION 'returns: more money back than was paid' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER returns_money_check
  AFTER INSERT OR UPDATE ON returns
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION returns_money_check();
CREATE CONSTRAINT TRIGGER return_items_money_check
  AFTER INSERT ON return_items
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION returns_money_check();

-- ---------------------------------------------------------------------------
-- Reviews
-- ---------------------------------------------------------------------------
CREATE TABLE "reviews" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "store_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "author_name" TEXT NOT NULL,
    "rating" SMALLINT NOT NULL,
    "body" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "hide_reason" TEXT,
    "moderated_by" TEXT,
    "moderated_at" TIMESTAMP(3),
    "reply" TEXT,
    "replied_by" TEXT,
    "replied_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "reviews_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "reviews_rating" CHECK ("rating" BETWEEN 1 AND 5),
    CONSTRAINT "reviews_body" CHECK ("body" IS NULL OR char_length("body") BETWEEN 1 AND 1000),
    CONSTRAINT "reviews_author" CHECK (char_length("author_name") BETWEEN 1 AND 40),
    CONSTRAINT "reviews_status" CHECK ("status" IN ('pending', 'published', 'hidden')),
    CONSTRAINT "reviews_hide_reason" CHECK ("hide_reason" IS NULL OR char_length("hide_reason") BETWEEN 3 AND 300),
    CONSTRAINT "reviews_reply" CHECK ("reply" IS NULL OR char_length("reply") BETWEEN 1 AND 1000),
    CONSTRAINT "reviews_replied" CHECK (("reply" IS NULL) = ("replied_at" IS NULL))
);
CREATE UNIQUE INDEX "reviews_order_id_key" ON "reviews"("order_id");
CREATE INDEX "reviews_store_id_status_created_at_idx" ON "reviews"("store_id", "status", "created_at");
CREATE INDEX "reviews_status_created_at_idx" ON "reviews"("status", "created_at");
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Only the customer who collected the order rates it (F25). The store may only
-- write its reply; the mall moderates; nobody changes the stars or the words.
CREATE FUNCTION reviews_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  o record;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT store_id, customer_id, status INTO o FROM orders WHERE id = NEW.order_id;
    IF NOT FOUND OR o.store_id <> NEW.store_id OR o.customer_id <> NEW.customer_id OR o.status <> 'picked_up' THEN
      RAISE EXCEPTION 'reviews: only the customer of a collected order may rate it' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.status = 'hidden' OR NEW.reply IS NOT NULL OR NEW.moderated_at IS NOT NULL THEN
      RAISE EXCEPTION 'reviews: a new review is pending or published, without a reply' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF ROW(NEW.store_id, NEW.order_id, NEW.customer_id, NEW.author_name, NEW.rating, NEW.body, NEW.created_at)
     IS DISTINCT FROM ROW(OLD.store_id, OLD.order_id, OLD.customer_id, OLD.author_name, OLD.rating, OLD.body, OLD.created_at) THEN
    RAISE EXCEPTION 'reviews: the review itself cannot change' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT app_is_staff() AND ROW(NEW.status, NEW.hide_reason, NEW.moderated_by, NEW.moderated_at)
     IS DISTINCT FROM ROW(OLD.status, OLD.hide_reason, OLD.moderated_by, OLD.moderated_at) THEN
    RAISE EXCEPTION 'reviews: only the mall moderates' USING ERRCODE = 'check_violation';
  END IF;
  IF app_is_staff() AND NOT (NEW.store_id = ANY (app_store_ids()))
     AND ROW(NEW.reply, NEW.replied_by, NEW.replied_at) IS DISTINCT FROM ROW(OLD.reply, OLD.replied_by, OLD.replied_at) THEN
    RAISE EXCEPTION 'reviews: only the store replies' USING ERRCODE = 'check_violation';
  END IF;
  NEW.updated_at := now() AT TIME ZONE 'UTC';
  RETURN NEW;
END $$;
CREATE TRIGGER reviews_guard
  BEFORE INSERT OR UPDATE ON reviews
  FOR EACH ROW EXECUTE FUNCTION reviews_guard();

-- ---------------------------------------------------------------------------
-- Rights and row-level security
-- ---------------------------------------------------------------------------
REVOKE DELETE, TRUNCATE ON returns, return_items, reviews FROM db_app;
REVOKE UPDATE ON return_items FROM db_app;
REVOKE TRUNCATE ON return_policies FROM db_app;

ALTER TABLE return_policies ENABLE ROW LEVEL SECURITY;
-- Rules are public: the site shows them before and after a purchase.
CREATE POLICY return_policies_read ON return_policies FOR SELECT USING (true);
CREATE POLICY return_policies_write ON return_policies FOR ALL
  USING ((store_id IS NULL AND app_is_staff()) OR store_id = ANY (app_store_ids()))
  WITH CHECK ((store_id IS NULL AND app_is_staff()) OR store_id = ANY (app_store_ids()));

ALTER TABLE returns ENABLE ROW LEVEL SECURITY;
CREATE POLICY returns_read ON returns FOR SELECT
  USING (app_is_staff() OR store_id = ANY (app_store_ids()) OR customer_id = app_customer_id());
CREATE POLICY returns_insert ON returns FOR INSERT
  WITH CHECK (customer_id = app_customer_id());
-- The customer withdraws or adds the photo; the store decides; the mall may look and help.
CREATE POLICY returns_update ON returns FOR UPDATE
  USING (app_is_staff() OR store_id = ANY (app_store_ids()) OR customer_id = app_customer_id())
  WITH CHECK (app_is_staff() OR store_id = ANY (app_store_ids()) OR customer_id = app_customer_id());

ALTER TABLE return_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY return_items_read ON return_items FOR SELECT
  USING (
    app_is_staff() OR store_id = ANY (app_store_ids())
    OR EXISTS (SELECT 1 FROM returns r WHERE r.id = return_id AND r.customer_id = app_customer_id())
  );
CREATE POLICY return_items_insert ON return_items FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM returns r WHERE r.id = return_id AND r.customer_id = app_customer_id()));

ALTER TABLE reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY reviews_read ON reviews FOR SELECT
  USING (
    app_is_staff() OR store_id = ANY (app_store_ids()) OR customer_id = app_customer_id()
    OR (status = 'published' AND EXISTS (SELECT 1 FROM stores s WHERE s.id = store_id AND s.status = 'published'))
  );
CREATE POLICY reviews_insert ON reviews FOR INSERT
  WITH CHECK (customer_id = app_customer_id());
CREATE POLICY reviews_update ON reviews FOR UPDATE
  USING (app_is_staff() OR store_id = ANY (app_store_ids()))
  WITH CHECK (app_is_staff() OR store_id = ANY (app_store_ids()));
