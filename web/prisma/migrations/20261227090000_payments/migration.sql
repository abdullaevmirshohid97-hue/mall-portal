-- Stage 8: store payment connections (PRD F22, F31; ARCHITECTURE 5.1; checklist S9-S15).
-- Every store connects its OWN merchant account (Payme, Click, ATMOS); money goes
-- straight to the store, the mall never holds it. The merchant secret is stored
-- only encrypted (envelope encryption in src/server/payment-crypto.ts): the
-- database never sees it in clear, and no column here can be decrypted without
-- the master key in the server's environment.
--
-- Rules the database holds even if the app has a bug:
--   * one ACTIVE key per store and provider; a key's history is append-only;
--   * a revoked key never comes back; a key's secret never changes;
--   * one provider transaction id is used once (UNIQUE) and a payment has at
--     most one open-or-performed transaction (no double charge);
--   * amounts never change after creation; payment states move forward only;
--   * an order payment needs the mall's switch "payments_enabled" (test payments
--     are allowed before it, so a store can check its keys).

CREATE TYPE "payment_provider" AS ENUM ('payme', 'click', 'atmos');

ALTER TABLE "store_permissions" ADD COLUMN "payments_enabled" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "payment_credentials" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "store_id" UUID NOT NULL,
    "provider" "payment_provider" NOT NULL,
    "version" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "public_config" JSONB NOT NULL DEFAULT '{}',
    "secret_ciphertext" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "master_key_id" TEXT NOT NULL,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tested_at" TIMESTAMP(3),
    "activated_at" TIMESTAMP(3),
    "retired_at" TIMESTAMP(3),
    "grace_until" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),
    "revoked_by_id" TEXT,
    "revoke_reason" TEXT,
    CONSTRAINT "payment_credentials_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "payment_credentials_store_id_provider_version_key" ON "payment_credentials"("store_id", "provider", "version");
CREATE UNIQUE INDEX "payment_credentials_one_active" ON "payment_credentials"("store_id", "provider") WHERE "status" = 'active';

CREATE TABLE "payment_credential_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "credential_id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "event" TEXT NOT NULL,
    "actor_id" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ip" TEXT,
    "reason" TEXT,
    CONSTRAINT "payment_credential_events_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "payment_credential_events_store_id_at_idx" ON "payment_credential_events"("store_id", "at");
CREATE INDEX "payment_credential_events_credential_id_idx" ON "payment_credential_events"("credential_id");

CREATE TABLE "payments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "store_id" UUID NOT NULL,
    "provider" "payment_provider" NOT NULL,
    "credential_id" UUID NOT NULL,
    "purpose" TEXT NOT NULL,
    "order_id" UUID,
    "amount_uzs" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'created',
    "provider_ref" TEXT,
    "checkout_url" TEXT,
    "receipt" JSONB,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "paid_at" TIMESTAMP(3),
    "cancelled_at" TIMESTAMP(3),
    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "payments_store_id_created_at_idx" ON "payments"("store_id", "created_at");
CREATE INDEX "payments_status_created_at_idx" ON "payments"("status", "created_at");
CREATE INDEX "payments_order_id_idx" ON "payments"("order_id");

CREATE TABLE "payment_transactions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "seq" BIGINT GENERATED ALWAYS AS IDENTITY,
    "payment_id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "provider" "payment_provider" NOT NULL,
    "credential_id" UUID NOT NULL,
    "provider_txn_id" TEXT NOT NULL,
    "state" INTEGER NOT NULL,
    "amount_tiyin" BIGINT NOT NULL,
    "provider_time" BIGINT,
    "create_time" BIGINT NOT NULL,
    "perform_time" BIGINT NOT NULL DEFAULT 0,
    "cancel_time" BIGINT NOT NULL DEFAULT 0,
    "reason" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "payment_transactions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "payment_transactions_seq_key" ON "payment_transactions"("seq");
CREATE UNIQUE INDEX "payment_transactions_provider_provider_txn_id_key" ON "payment_transactions"("provider", "provider_txn_id");
-- At most one transaction per payment that is open (1) or performed (2): no double charge.
CREATE UNIQUE INDEX "payment_transactions_one_live" ON "payment_transactions"("payment_id") WHERE "state" IN (1, 2);
CREATE INDEX "payment_transactions_store_id_create_time_idx" ON "payment_transactions"("store_id", "create_time");

ALTER TABLE "payment_credentials" ADD CONSTRAINT "payment_credentials_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "payment_credentials" ADD CONSTRAINT "payment_credentials_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "payment_credentials" ADD CONSTRAINT "payment_credentials_revoked_by_id_fkey" FOREIGN KEY ("revoked_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "payment_credential_events" ADD CONSTRAINT "payment_credential_events_credential_id_fkey" FOREIGN KEY ("credential_id") REFERENCES "payment_credentials"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "payment_credential_events" ADD CONSTRAINT "payment_credential_events_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "payments" ADD CONSTRAINT "payments_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "payments" ADD CONSTRAINT "payments_credential_id_fkey" FOREIGN KEY ("credential_id") REFERENCES "payment_credentials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "payments" ADD CONSTRAINT "payments_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_credential_id_fkey" FOREIGN KEY ("credential_id") REFERENCES "payment_credentials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Data rules
-- ---------------------------------------------------------------------------
ALTER TABLE "payment_credentials" ADD CONSTRAINT "payment_credentials_status" CHECK ("status" IN ('pending', 'active', 'retired', 'revoked'));
ALTER TABLE "payment_credentials" ADD CONSTRAINT "payment_credentials_version" CHECK ("version" >= 1);
ALTER TABLE "payment_credentials" ADD CONSTRAINT "payment_credentials_fingerprint" CHECK (char_length("fingerprint") BETWEEN 1 AND 16);
ALTER TABLE "payment_credentials" ADD CONSTRAINT "payment_credentials_reason" CHECK ("revoke_reason" IS NULL OR char_length("revoke_reason") <= 300);
ALTER TABLE "payment_credential_events" ADD CONSTRAINT "payment_credential_events_event" CHECK ("event" IN ('created', 'tested', 'activated', 'retired', 'revoked', 'grace_expired'));
ALTER TABLE "payment_credential_events" ADD CONSTRAINT "payment_credential_events_reason" CHECK ("reason" IS NULL OR char_length("reason") <= 300);
ALTER TABLE "payments" ADD CONSTRAINT "payments_purpose" CHECK ("purpose" IN ('test', 'order'));
ALTER TABLE "payments" ADD CONSTRAINT "payments_status" CHECK ("status" IN ('created', 'pending', 'paid', 'cancelled', 'refunded'));
ALTER TABLE "payments" ADD CONSTRAINT "payments_amount" CHECK ("amount_uzs" BETWEEN 1000 AND 100000000);
-- A test payment has no order (orders and their FK arrive in Stage 10).
ALTER TABLE "payments" ADD CONSTRAINT "payments_order" CHECK ("purpose" <> 'test' OR "order_id" IS NULL);
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_state" CHECK ("state" IN (1, 2, -1, -2));
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_amount" CHECK ("amount_tiyin" > 0);
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_txn_id" CHECK (char_length("provider_txn_id") BETWEEN 1 AND 64);

-- The cabinet may manage keys only when the mall switched "can_manage_payments" on.
CREATE FUNCTION store_can_manage_payments(sid uuid) RETURNS boolean
  LANGUAGE sql STABLE AS $$
  SELECT COALESCE((SELECT can_manage_payments FROM store_permissions WHERE store_id = sid), false)
$$;

CREATE FUNCTION store_payments_enabled(sid uuid) RETURNS boolean
  LANGUAGE sql STABLE AS $$
  SELECT COALESCE((SELECT payments_enabled FROM store_permissions WHERE store_id = sid), false)
$$;

-- Keys: a new key gets the next version and starts "pending"; afterwards only its
-- status (forward only) and the matching time stamps change. Never deleted.
CREATE FUNCTION payment_credentials_guard() RETURNS trigger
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
  -- every other change needs the store's switch.
  IF NOT app_is_staff() AND NEW.status IS DISTINCT FROM 'revoked' AND NOT store_can_manage_payments(NEW.store_id)
     AND NEW.tested_at IS NOT DISTINCT FROM OLD.tested_at THEN
    RAISE EXCEPTION 'payment_credentials: this store may not manage payment keys' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER payment_credentials_guard
  BEFORE INSERT OR UPDATE OR DELETE ON payment_credentials
  FOR EACH ROW EXECUTE FUNCTION payment_credentials_guard();

CREATE FUNCTION payment_history_immutable() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_user <> 'db_app' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION '%: history is append-only', TG_TABLE_NAME USING ERRCODE = 'check_violation';
END $$;
CREATE TRIGGER payment_credential_events_immutable
  BEFORE UPDATE OR DELETE ON payment_credential_events
  FOR EACH ROW EXECUTE FUNCTION payment_history_immutable();

-- Events are written for the key's own store only.
CREATE FUNCTION payment_credential_events_store() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM payment_credentials c WHERE c.id = NEW.credential_id AND c.store_id = NEW.store_id) THEN
    RAISE EXCEPTION 'payment_credential_events: the key belongs to another store' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER payment_credential_events_store
  BEFORE INSERT ON payment_credential_events
  FOR EACH ROW EXECUTE FUNCTION payment_credential_events_store();

-- Payments: amount, store, provider and key are fixed; states move forward.
CREATE FUNCTION payments_guard() RETURNS trigger
  LANGUAGE plpgsql AS $$
DECLARE
  c payment_credentials%ROWTYPE;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF current_user = 'db_app' THEN
      RAISE EXCEPTION 'payments: a payment is a record and is never deleted' USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'INSERT' THEN
    SELECT * INTO c FROM payment_credentials WHERE id = NEW.credential_id;
    IF c.id IS NULL OR c.store_id <> NEW.store_id OR c.provider <> NEW.provider THEN
      RAISE EXCEPTION 'payments: the key belongs to another store or provider' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.purpose = 'order' AND (c.status <> 'active' OR NOT store_payments_enabled(NEW.store_id)) THEN
      RAISE EXCEPTION 'payments: online payments are switched off for this store' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.purpose = 'test' AND c.status NOT IN ('pending', 'active') THEN
      RAISE EXCEPTION 'payments: a test needs a pending or active key' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.status <> 'created' THEN
      RAISE EXCEPTION 'payments: a new payment starts created' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.store_id IS DISTINCT FROM OLD.store_id OR NEW.provider IS DISTINCT FROM OLD.provider
     OR NEW.credential_id IS DISTINCT FROM OLD.credential_id OR NEW.amount_uzs IS DISTINCT FROM OLD.amount_uzs
     OR NEW.purpose IS DISTINCT FROM OLD.purpose OR NEW.order_id IS DISTINCT FROM OLD.order_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'payments: amount, store and key never change' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
       (OLD.status = 'created' AND NEW.status IN ('pending', 'paid', 'cancelled'))
    OR (OLD.status = 'pending' AND NEW.status IN ('created', 'paid', 'cancelled'))
    OR (OLD.status = 'paid' AND NEW.status = 'refunded')
  ) THEN
    RAISE EXCEPTION 'payments: % -> % is not allowed', OLD.status, NEW.status USING ERRCODE = 'check_violation';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER payments_guard
  BEFORE INSERT OR UPDATE OR DELETE ON payments
  FOR EACH ROW EXECUTE FUNCTION payments_guard();

-- Provider transactions: amount and ids fixed, states 1 -> 2 / -1, 2 -> -2.
CREATE FUNCTION payment_transactions_guard() RETURNS trigger
  LANGUAGE plpgsql AS $$
DECLARE
  p payments%ROWTYPE;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF current_user = 'db_app' THEN
      RAISE EXCEPTION 'payment_transactions: never deleted' USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'INSERT' THEN
    SELECT * INTO p FROM payments WHERE id = NEW.payment_id;
    IF p.id IS NULL OR p.store_id <> NEW.store_id OR p.provider <> NEW.provider THEN
      RAISE EXCEPTION 'payment_transactions: payment of another store or provider' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.amount_tiyin <> p.amount_uzs::bigint * 100 THEN
      RAISE EXCEPTION 'payment_transactions: amount differs from the payment' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.state <> 1 THEN
      RAISE EXCEPTION 'payment_transactions: a transaction starts open' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.payment_id IS DISTINCT FROM OLD.payment_id OR NEW.store_id IS DISTINCT FROM OLD.store_id
     OR NEW.provider IS DISTINCT FROM OLD.provider OR NEW.provider_txn_id IS DISTINCT FROM OLD.provider_txn_id
     OR NEW.amount_tiyin IS DISTINCT FROM OLD.amount_tiyin OR NEW.create_time IS DISTINCT FROM OLD.create_time
     OR NEW.credential_id IS DISTINCT FROM OLD.credential_id THEN
    RAISE EXCEPTION 'payment_transactions: ids and amount never change' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.state IS DISTINCT FROM OLD.state AND NOT (
       (OLD.state = 1 AND NEW.state IN (2, -1))
    OR (OLD.state = 2 AND NEW.state = -2)
  ) THEN
    RAISE EXCEPTION 'payment_transactions: % -> % is not allowed', OLD.state, NEW.state USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER payment_transactions_guard
  BEFORE INSERT OR UPDATE OR DELETE ON payment_transactions
  FOR EACH ROW EXECUTE FUNCTION payment_transactions_guard();

-- ---------------------------------------------------------------------------
-- Row-level security: a store sees and writes only its own keys and payments;
-- mall staff see all. Provider webhooks run in the store's context (the store
-- comes from the webhook URL and is proven by the key's signature).
-- ---------------------------------------------------------------------------
-- Money history is never deleted by the app (the triggers say the same; two locks).
-- A store that has keys or payments cannot be deleted (RESTRICT above): hide it instead.
REVOKE DELETE, TRUNCATE ON payment_credentials, payment_credential_events, payments, payment_transactions FROM db_app;

ALTER TABLE payment_credentials ENABLE ROW LEVEL SECURITY;
CREATE POLICY payment_credentials_rw ON payment_credentials FOR ALL
  USING (app_is_staff() OR store_id = ANY (app_store_ids()))
  WITH CHECK (app_is_staff() OR store_id = ANY (app_store_ids()));

ALTER TABLE payment_credential_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY payment_credential_events_rw ON payment_credential_events FOR ALL
  USING (app_is_staff() OR store_id = ANY (app_store_ids()))
  WITH CHECK (app_is_staff() OR store_id = ANY (app_store_ids()));

ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
CREATE POLICY payments_rw ON payments FOR ALL
  USING (app_is_staff() OR store_id = ANY (app_store_ids()))
  WITH CHECK (app_is_staff() OR store_id = ANY (app_store_ids()));

ALTER TABLE payment_transactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY payment_transactions_rw ON payment_transactions FOR ALL
  USING (app_is_staff() OR store_id = ANY (app_store_ids()))
  WITH CHECK (app_is_staff() OR store_id = ANY (app_store_ids()));
