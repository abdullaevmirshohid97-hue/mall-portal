-- 1.1.0: what a customer may do with their own data (F43, F54, S16, S30) and the
-- mall's SMS limits (#37).
--   * a till sale is linked to a customer only with a one-time code the customer
--     shows on their own phone (#94): the cashier cannot look anybody up;
--   * the customer's Telegram may show their purchases (own table, own codes);
--   * a customer can erase their personal data; sales and receipts stay, without a name.

-- ------------------------------------------------------------------ SMS limits
CREATE TABLE "mall_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    -- Codes one phone may ask for in 10 minutes (never unlimited: each one costs money).
    "otp_per_phone" INTEGER NOT NULL DEFAULT 3,
    -- Codes per address and for the whole site in an hour; 0 = no limit.
    "otp_per_ip" INTEGER NOT NULL DEFAULT 30,
    "otp_site" INTEGER NOT NULL DEFAULT 0,
    "updated_by" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "mall_settings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "mall_settings_one_row" CHECK ("id" = 1),
    CONSTRAINT "mall_settings_otp" CHECK ("otp_per_phone" BETWEEN 1 AND 20 AND "otp_per_ip" BETWEEN 0 AND 10000 AND "otp_site" BETWEEN 0 AND 100000)
);
INSERT INTO "mall_settings" ("id") VALUES (1);
ALTER TABLE mall_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY mall_settings_read ON mall_settings FOR SELECT USING (true);
CREATE POLICY mall_settings_update ON mall_settings FOR UPDATE USING (app_is_staff()) WITH CHECK (app_is_staff());
REVOKE INSERT, DELETE, TRUNCATE ON mall_settings FROM db_app;

-- ------------------------------------------------------------------ till code
CREATE TABLE "customer_till_codes" (
    "customer_id" UUID NOT NULL,
    "code_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    -- Set by customer_till_claim(): which store used it, in which transaction.
    "claimed_store" UUID,
    "claimed_tx" TEXT,
    CONSTRAINT "customer_till_codes_pkey" PRIMARY KEY ("customer_id"),
    CONSTRAINT "customer_till_codes_hash" CHECK ("code_hash" ~ '^[0-9a-f]{64}$')
);
CREATE UNIQUE INDEX "customer_till_codes_code_hash_key" ON "customer_till_codes"("code_hash");
ALTER TABLE "customer_till_codes" ADD CONSTRAINT "customer_till_codes_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE customer_till_codes ENABLE ROW LEVEL SECURITY; -- no policies: only the functions below
REVOKE ALL ON customer_till_codes FROM db_app;

-- The signed-in customer makes a code (an older one stops working).
CREATE FUNCTION customer_till_code_new(p_hash text) RETURNS timestamp(3)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  until timestamp(3) := (now() AT TIME ZONE 'UTC') + interval '5 minutes';
BEGIN
  IF app_customer_id() IS NULL OR NOT EXISTS (SELECT 1 FROM customers WHERE id = app_customer_id() AND disabled_at IS NULL) THEN
    RAISE EXCEPTION 'customer_till_code_new: no customer' USING ERRCODE = '42501';
  END IF;
  INSERT INTO customer_till_codes (customer_id, code_hash, expires_at) VALUES (app_customer_id(), p_hash, until)
  ON CONFLICT (customer_id) DO UPDATE SET code_hash = EXCLUDED.code_hash, expires_at = EXCLUDED.expires_at, claimed_store = NULL, claimed_tx = NULL;
  RETURN until;
END $$;

-- The till uses the code up, inside the sale's transaction. NULL: unknown, used or expired.
CREATE FUNCTION customer_till_claim(p_store uuid, p_hash text) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  cid uuid;
BEGIN
  IF NOT (p_store = ANY (app_store_ids())) THEN
    RAISE EXCEPTION 'customer_till_claim: not your store' USING ERRCODE = '42501';
  END IF;
  UPDATE customer_till_codes t SET claimed_store = p_store, claimed_tx = pg_current_xact_id()::text, expires_at = '-infinity'
   WHERE t.code_hash = p_hash AND t.expires_at > (now() AT TIME ZONE 'UTC')
     AND EXISTS (SELECT 1 FROM customers c WHERE c.id = t.customer_id AND c.disabled_at IS NULL)
  RETURNING t.customer_id INTO cid;
  RETURN cid;
END $$;

CREATE FUNCTION customer_till_claimed(p_store uuid, p_customer uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM customer_till_codes
                 WHERE customer_id = p_customer AND claimed_store = p_store AND claimed_tx = pg_current_xact_id()::text)
$$;
REVOKE ALL ON FUNCTION customer_till_code_new(text), customer_till_claim(uuid, text), customer_till_claimed(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION customer_till_code_new(text), customer_till_claim(uuid, text), customer_till_claimed(uuid, uuid) TO db_app;

-- A till sale names a customer only if that customer's code was used in this very transaction.
CREATE OR REPLACE FUNCTION sales_links_guard() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.order_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM orders o
                   WHERE o.id = NEW.order_id AND o.store_id = NEW.store_id
                     AND o.customer_id IS NOT DISTINCT FROM NEW.customer_id) THEN
      RAISE EXCEPTION 'sales: the order belongs to another store or customer' USING ERRCODE = 'check_violation';
    END IF;
  ELSIF NEW.customer_id IS NOT NULL AND current_user = 'db_app' AND NOT customer_till_claimed(NEW.store_id, NEW.customer_id) THEN
    RAISE EXCEPTION 'sales: a till sale is linked to a customer only with the customer''s consent (#94)' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

-- ------------------------------------------------------------------ customer's Telegram
CREATE TABLE "customer_telegram" (
    "customer_id" UUID NOT NULL,
    -- Open link code (SHA-256, 15 minutes), and the linked Telegram user.
    "code_hash" TEXT,
    "code_expires_at" TIMESTAMP(3),
    "telegram_id" BIGINT,
    "linked_at" TIMESTAMP(3),
    CONSTRAINT "customer_telegram_pkey" PRIMARY KEY ("customer_id"),
    CONSTRAINT "customer_telegram_id" CHECK ("telegram_id" IS NULL OR "telegram_id" > 0),
    CONSTRAINT "customer_telegram_hash" CHECK ("code_hash" IS NULL OR "code_hash" ~ '^[0-9a-f]{64}$')
);
CREATE UNIQUE INDEX "customer_telegram_code_hash_key" ON "customer_telegram"("code_hash");
CREATE UNIQUE INDEX "customer_telegram_telegram_id_key" ON "customer_telegram"("telegram_id");
ALTER TABLE "customer_telegram" ADD CONSTRAINT "customer_telegram_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE customer_telegram ENABLE ROW LEVEL SECURITY;
CREATE POLICY customer_telegram_own_read ON customer_telegram FOR SELECT USING (customer_id = app_customer_id());
CREATE POLICY customer_telegram_own_delete ON customer_telegram FOR DELETE USING (customer_id = app_customer_id());
REVOKE INSERT, UPDATE, TRUNCATE ON customer_telegram FROM db_app;

CREATE FUNCTION customer_telegram_code(p_hash text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF app_customer_id() IS NULL THEN
    RAISE EXCEPTION 'customer_telegram_code: no customer' USING ERRCODE = '42501';
  END IF;
  INSERT INTO customer_telegram (customer_id, code_hash, code_expires_at)
  VALUES (app_customer_id(), p_hash, (now() AT TIME ZONE 'UTC') + interval '15 minutes')
  ON CONFLICT (customer_id) DO UPDATE SET code_hash = EXCLUDED.code_hash, code_expires_at = EXCLUDED.code_expires_at;
END $$;

CREATE FUNCTION customer_telegram_claim(p_hash text, p_telegram_id bigint) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  cid uuid;
BEGIN
  IF p_telegram_id IS NULL OR p_telegram_id <= 0 THEN RETURN false; END IF;
  -- Two codes claimed by one Telegram user at once queue here (unique index otherwise).
  PERFORM pg_advisory_xact_lock(hashtextextended('customer_telegram:' || p_telegram_id::text, 0));
  UPDATE customer_telegram SET code_hash = NULL, code_expires_at = NULL
   WHERE code_hash = p_hash AND code_expires_at > (now() AT TIME ZONE 'UTC') RETURNING customer_id INTO cid;
  IF cid IS NULL THEN RETURN false; END IF;
  UPDATE customer_telegram SET telegram_id = NULL, linked_at = NULL WHERE telegram_id = p_telegram_id AND customer_id <> cid;
  UPDATE customer_telegram SET telegram_id = p_telegram_id, linked_at = now() AT TIME ZONE 'UTC' WHERE customer_id = cid;
  RETURN true;
END $$;

CREATE FUNCTION customer_of_telegram(p_telegram_id bigint) RETURNS uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT t.customer_id FROM customer_telegram t JOIN customers c ON c.id = t.customer_id
  WHERE t.telegram_id = p_telegram_id AND c.disabled_at IS NULL
$$;

CREATE FUNCTION customer_telegram_unlink(p_telegram_id bigint) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  DELETE FROM customer_telegram WHERE telegram_id = p_telegram_id;
  RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION customer_telegram_code(text), customer_telegram_claim(text, bigint), customer_of_telegram(bigint), customer_telegram_unlink(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION customer_telegram_code(text), customer_telegram_claim(text, bigint), customer_of_telegram(bigint), customer_telegram_unlink(bigint) TO db_app;

-- ------------------------------------------------------------------ erasure (S16)
-- An erased customer keeps a row (sales point at it) with no phone and no name.
ALTER TABLE customers DROP CONSTRAINT customers_phone_format;
ALTER TABLE customers ADD CONSTRAINT customers_phone_format
  CHECK (phone ~ '^\+998[0-9]{9}$' OR (disabled_at IS NOT NULL AND name IS NULL AND phone = 'erased:' || id::text));

-- Marks "this customer is being erased in this transaction"; only customer_erase() writes it.
CREATE TABLE "customer_erasures" (
    "customer_id" UUID NOT NULL,
    "tx" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "customer_erasures_pkey" PRIMARY KEY ("customer_id")
);
ALTER TABLE customer_erasures ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON customer_erasures FROM db_app;
CREATE FUNCTION customer_erasing(p_customer uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM customer_erasures WHERE customer_id = p_customer AND tx = pg_current_xact_id()::text)
$$;
REVOKE ALL ON FUNCTION customer_erasing(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION customer_erasing(uuid) TO db_app; -- the triggers' WHEN runs as the caller

-- "Closed returns and reviews never change" has one exception: the erasure of the personal words in them.
DROP TRIGGER returns_guard ON returns;
CREATE TRIGGER returns_guard BEFORE INSERT ON returns FOR EACH ROW EXECUTE FUNCTION returns_guard();
CREATE TRIGGER returns_guard_update BEFORE UPDATE ON returns FOR EACH ROW
  WHEN (NOT customer_erasing(OLD.customer_id)) EXECUTE FUNCTION returns_guard();
DROP TRIGGER returns_customer_guard ON returns;
CREATE TRIGGER returns_customer_guard BEFORE UPDATE ON returns FOR EACH ROW
  WHEN (NOT customer_erasing(OLD.customer_id)) EXECUTE FUNCTION returns_customer_guard();
DROP TRIGGER reviews_guard ON reviews;
CREATE TRIGGER reviews_guard BEFORE INSERT ON reviews FOR EACH ROW EXECUTE FUNCTION reviews_guard();
CREATE TRIGGER reviews_guard_update BEFORE UPDATE ON reviews FOR EACH ROW
  WHEN (NOT customer_erasing(OLD.customer_id)) EXECUTE FUNCTION reviews_guard();

-- Erases the signed-in customer. Refused while an order or a return is open.
-- Returns the ids of return photos, whose files the server then deletes.
CREATE FUNCTION customer_erase() RETURNS uuid[]
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  cid uuid := app_customer_id();
  v_phone text;
  photos uuid[];
BEGIN
  SELECT phone INTO v_phone FROM customers WHERE id = cid AND disabled_at IS NULL FOR UPDATE;
  IF v_phone IS NULL THEN
    RAISE EXCEPTION 'customer_erase: no customer' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM orders WHERE customer_id = cid AND status NOT IN ('picked_up', 'cancelled'))
     OR EXISTS (SELECT 1 FROM returns WHERE customer_id = cid AND status IN ('requested', 'approved')) THEN
    RAISE EXCEPTION 'customer_erase: an order or a return is open' USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO customer_erasures (customer_id, tx) VALUES (cid, pg_current_xact_id()::text);
  SELECT coalesce(array_agg(photo_id), '{}') INTO photos FROM returns WHERE customer_id = cid AND photo_id IS NOT NULL;
  UPDATE orders SET contact_name = '—', contact_phone = '+998000000000', note = NULL,
         delivery_address = CASE WHEN fulfilment = 'delivery' THEN '———————' ELSE NULL END
   WHERE customer_id = cid;
  UPDATE returns SET description = 'Mijoz ma''lumoti o''chirilgan', photo_id = NULL WHERE customer_id = cid;
  UPDATE reviews SET author_name = 'Mijoz', body = NULL WHERE customer_id = cid;
  DELETE FROM customer_sessions WHERE customer_id = cid;
  DELETE FROM customer_otps WHERE phone = v_phone;
  DELETE FROM customer_till_codes WHERE customer_id = cid;
  DELETE FROM customer_telegram WHERE customer_id = cid;
  UPDATE customers SET phone = 'erased:' || cid::text, name = NULL, disabled_at = now() AT TIME ZONE 'UTC' WHERE id = cid;
  INSERT INTO audit_log (actor_id, actor_kind, action, entity, entity_id) VALUES (cid::text, 'customer', 'customer.erase', 'customer', cid::text);
  RETURN photos;
END $$;
REVOKE ALL ON FUNCTION customer_erase() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION customer_erase() TO db_app;
