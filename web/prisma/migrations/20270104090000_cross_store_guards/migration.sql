-- Review of 1.0.x (four-angle review, 2026-12-21): the database holds links
-- between stores and customers even if the app has a bug (R2 rule: "kod xato
-- qilsa ham baza ushlaydi"). No table or column changes; schema.prisma is unchanged.

-- 1. An order is written for the signed-in customer only. Before, any store
--    context could insert an order (and so a sale) for any customer and then read
--    that customer's name and phone through customers_read / store_customers().
DROP POLICY orders_write ON orders;
CREATE POLICY orders_write ON orders FOR INSERT
  WITH CHECK (store_id = ANY (app_store_ids()) AND customer_id = app_customer_id());

-- 2. A sale points at an order of the same store and the same customer; a till
--    sale has no customer until the customer agrees (#94, S18 review). The owner
--    role (tests, a future consent migration) may still write such a link.
CREATE FUNCTION sales_links_guard() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.order_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM orders o
                   WHERE o.id = NEW.order_id AND o.store_id = NEW.store_id
                     AND o.customer_id IS NOT DISTINCT FROM NEW.customer_id) THEN
      RAISE EXCEPTION 'sales: the order belongs to another store or customer' USING ERRCODE = 'check_violation';
    END IF;
  ELSIF NEW.customer_id IS NOT NULL AND current_user = 'db_app' THEN
    RAISE EXCEPTION 'sales: a till sale is linked to a customer only with the customer''s consent (#94)' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER sales_links_guard
  BEFORE INSERT ON sales
  FOR EACH ROW EXECUTE FUNCTION sales_links_guard();

-- 3. An order payment is for an order of the same store and for exactly its total (S14).
CREATE FUNCTION payments_order_link() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.order_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM orders o WHERE o.id = NEW.order_id AND o.store_id = NEW.store_id AND o.total_uzs = NEW.amount_uzs) THEN
    RAISE EXCEPTION 'payments: the order belongs to another store or its total differs' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER payments_order_link
  BEFORE INSERT ON payments
  FOR EACH ROW EXECUTE FUNCTION payments_order_link();

-- 4. A receipt is queued for a payment of the same store and order: a row planted
--    by another store can no longer block the real one (queueReceipt skips duplicates).
CREATE FUNCTION fiscal_receipts_link() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM payments p
                 WHERE p.id = NEW.payment_id AND p.store_id = NEW.store_id AND p.order_id = NEW.order_id) THEN
    RAISE EXCEPTION 'fiscal_receipts: the payment belongs to another store or order' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER fiscal_receipts_link
  BEFORE INSERT ON fiscal_receipts
  FOR EACH ROW EXECUTE FUNCTION fiscal_receipts_link();

-- 5. product_sync_stock() is SECURITY DEFINER and changes any store's product:
--    only our own definer triggers may call it. "FROM PUBLIC" alone left db_app
--    its EXECUTE through the default privileges (infra/postgres/init/01-roles.sh).
ALTER FUNCTION product_variants_archived() SECURITY DEFINER SET search_path = public, pg_temp;
REVOKE ALL ON FUNCTION product_sync_stock(uuid) FROM PUBLIC, db_app;

-- 6. Without the store's payment switch, a store context may only record a test
--    result (tested_at alone). Before, the same UPDATE could also activate the key.
CREATE OR REPLACE FUNCTION payment_credentials_guard() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    -- The app never deletes key history; only the owner role may (tests, manual cleanup).
    IF current_user = 'db_app' THEN
      RAISE EXCEPTION 'payment_credentials: keys are history and are never deleted' USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NOT app_is_staff() AND NOT store_can_manage_payments(NEW.store_id) THEN
      RAISE EXCEPTION 'payment_credentials: this store may not manage payment keys' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.status <> 'pending' OR NEW.tested_at IS NOT NULL OR NEW.activated_at IS NOT NULL OR NEW.revoked_at IS NOT NULL THEN
      RAISE EXCEPTION 'payment_credentials: a new key starts pending' USING ERRCODE = 'check_violation';
    END IF;
    -- Serialize versions per store and provider.
    PERFORM pg_advisory_xact_lock(hashtext('payment_credentials:' || NEW.store_id::text || ':' || NEW.provider::text));
    SELECT COALESCE(max(version), 0) + 1 INTO NEW.version
      FROM payment_credentials WHERE store_id = NEW.store_id AND provider = NEW.provider;
    RETURN NEW;
  END IF;
  -- UPDATE
  IF NEW.store_id IS DISTINCT FROM OLD.store_id OR NEW.provider IS DISTINCT FROM OLD.provider
     OR NEW.version IS DISTINCT FROM OLD.version OR NEW.secret_ciphertext IS DISTINCT FROM OLD.secret_ciphertext
     OR NEW.fingerprint IS DISTINCT FROM OLD.fingerprint OR NEW.master_key_id IS DISTINCT FROM OLD.master_key_id
     OR NEW.public_config IS DISTINCT FROM OLD.public_config OR NEW.created_by_id IS DISTINCT FROM OLD.created_by_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'payment_credentials: a key never changes; add a new version' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
       (OLD.status = 'pending' AND NEW.status IN ('active', 'revoked'))
    OR (OLD.status = 'active' AND NEW.status IN ('retired', 'revoked'))
    OR (OLD.status = 'retired' AND NEW.status = 'revoked')
  ) THEN
    RAISE EXCEPTION 'payment_credentials: % -> % is not allowed', OLD.status, NEW.status USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.status = 'pending' AND NEW.status = 'active' AND NEW.tested_at IS NULL THEN
    RAISE EXCEPTION 'payment_credentials: a key is activated only after a successful test payment' USING ERRCODE = 'check_violation';
  END IF;
  -- Revoking is always allowed for the store and the mall (a leaked key must stop at once);
  -- recording a test result (tested_at and nothing else) comes from the provider's webhook;
  -- every other change needs the store's switch.
  IF NOT app_is_staff() AND NEW.status IS DISTINCT FROM 'revoked' AND NOT store_can_manage_payments(NEW.store_id)
     AND NOT (
       NEW.tested_at IS DISTINCT FROM OLD.tested_at
       AND ROW(NEW.status, NEW.activated_at, NEW.retired_at, NEW.grace_until, NEW.revoked_at, NEW.revoked_by_id, NEW.revoke_reason)
           IS NOT DISTINCT FROM ROW(OLD.status, OLD.activated_at, OLD.retired_at, OLD.grace_until, OLD.revoked_at, OLD.revoked_by_id, OLD.revoke_reason)
     ) THEN
    RAISE EXCEPTION 'payment_credentials: this store may not manage payment keys' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

-- 7. Key history: no UPDATE right at all (the trigger already refuses it), and an
--    event names its real author: the signed-in person, or nobody (a webhook).
REVOKE UPDATE ON payment_credential_events FROM db_app;
CREATE OR REPLACE FUNCTION payment_credential_events_store() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM payment_credentials c WHERE c.id = NEW.credential_id AND c.store_id = NEW.store_id) THEN
    RAISE EXCEPTION 'payment_credential_events: the key belongs to another store' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.actor_id IS NOT NULL AND NEW.actor_id IS DISTINCT FROM app_user_id() THEN
    RAISE EXCEPTION 'payment_credential_events: an event is written by its own author' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
