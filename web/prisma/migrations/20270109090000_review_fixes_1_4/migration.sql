-- 1.4.1: fixes from the independent review of 1.1.0-1.4.0 (2026-12-24).

-- H1. A customer reads the stores they bought or ordered from, also after the mall
--     hid one: their history and data rights must not depend on a store's status.
CREATE POLICY stores_read_buyer ON stores FOR SELECT USING (
  app_customer_id() IS NOT NULL AND (
    EXISTS (SELECT 1 FROM sales s WHERE s.store_id = stores.id AND s.customer_id = app_customer_id())
    OR EXISTS (SELECT 1 FROM orders o WHERE o.store_id = stores.id AND o.customer_id = app_customer_id())));

-- L4. No order for a customer who was erased a moment ago. The share lock makes a
--     checkout wait for an erasure in another tab, and then see it.
CREATE FUNCTION orders_customer_active() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM 1 FROM customers WHERE id = NEW.customer_id AND disabled_at IS NULL FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'orders: this customer account is closed' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION orders_customer_active() FROM PUBLIC, db_app;
CREATE TRIGGER orders_customer_active BEFORE INSERT ON orders FOR EACH ROW EXECUTE FUNCTION orders_customer_active();

-- L7. A used or expired code of somebody else no longer blocks the same digits.
CREATE OR REPLACE FUNCTION customer_till_code_new(p_hash text) RETURNS timestamp(3)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  until timestamp(3) := (now() AT TIME ZONE 'UTC') + interval '5 minutes';
BEGIN
  IF app_customer_id() IS NULL OR NOT EXISTS (SELECT 1 FROM customers WHERE id = app_customer_id() AND disabled_at IS NULL) THEN
    RAISE EXCEPTION 'customer_till_code_new: no customer' USING ERRCODE = '42501';
  END IF;
  DELETE FROM customer_till_codes WHERE code_hash = p_hash AND customer_id <> app_customer_id() AND expires_at <= (now() AT TIME ZONE 'UTC');
  INSERT INTO customer_till_codes (customer_id, code_hash, expires_at) VALUES (app_customer_id(), p_hash, until)
  ON CONFLICT (customer_id) DO UPDATE SET code_hash = EXCLUDED.code_hash, expires_at = EXCLUDED.expires_at, claimed_store = NULL, claimed_tx = NULL;
  RETURN until;
END $$;

-- L5. Erasure also clears what the store and the mall wrote about the person.
CREATE OR REPLACE FUNCTION customer_erase() RETURNS uuid[]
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
  UPDATE returns SET description = 'Mijoz ma''lumoti o''chirilgan', photo_id = NULL,
         decision_note = CASE WHEN decision_note IS NULL THEN NULL ELSE 'o''chirilgan' END
   WHERE customer_id = cid;
  UPDATE reviews SET author_name = 'Mijoz', body = NULL, reply = NULL, replied_by = NULL, replied_at = NULL WHERE customer_id = cid;
  DELETE FROM customer_sessions WHERE customer_id = cid;
  DELETE FROM customer_otps WHERE phone = v_phone;
  DELETE FROM customer_till_codes WHERE customer_id = cid;
  DELETE FROM customer_telegram WHERE customer_id = cid;
  UPDATE customers SET phone = 'erased:' || cid::text, name = NULL, promo_opt_in_at = NULL, disabled_at = now() AT TIME ZONE 'UTC' WHERE id = cid;
  INSERT INTO audit_log (actor_id, actor_kind, action, entity, entity_id) VALUES (cid::text, 'customer', 'customer.erase', 'customer', cid::text);
  RETURN photos;
END $$;

-- M1. "refused" = the provider would not take this one message: not paid, not repeated.
-- L3. An SMS is paid per part (about 153 Latin or 67 Cyrillic characters).
ALTER TABLE campaign_messages DROP CONSTRAINT campaign_messages_status;
ALTER TABLE campaign_messages ADD CONSTRAINT campaign_messages_status CHECK (status IN ('queued', 'sending', 'sent', 'failed', 'refused', 'skipped'));
ALTER TABLE "campaign_messages" ADD COLUMN "parts" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE campaign_messages ADD CONSTRAINT campaign_messages_parts CHECK (parts BETWEEN 1 AND 20);

CREATE OR REPLACE FUNCTION campaign_sms_used(p_store uuid) RETURNS integer
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce(sum(parts), 0)::int FROM campaign_messages
  WHERE store_id = p_store AND channel = 'sms' AND status NOT IN ('skipped', 'refused')
    AND created_at >= (date_trunc('month', now() AT TIME ZONE 'Asia/Tashkent') AT TIME ZONE 'Asia/Tashkent') AT TIME ZONE 'UTC'
$$;

-- L9. A store the mall hid, or whose promotions or sales section it switched off, sends nothing.
CREATE FUNCTION campaign_store_allowed(p_store uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT p_store IS NULL OR EXISTS (
    SELECT 1 FROM stores s JOIN store_permissions p ON p.store_id = s.id
    WHERE s.id = p_store AND s.status = 'published' AND p.can_promote AND p.can_view_sales)
$$;
REVOKE ALL ON FUNCTION campaign_store_allowed(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION campaign_store_allowed(uuid) TO db_app;

DROP FUNCTION campaign_approve(uuid, boolean);
-- p_parts = SMS parts of this text with the store's name and the unsubscribe link.
CREATE FUNCTION campaign_approve(p_id uuid, p_bot boolean, p_parts integer) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  c campaigns;
  sms_left integer;
  total integer;
  made integer;
BEGIN
  IF NOT app_is_staff() THEN
    RAISE EXCEPTION 'campaign_approve: only the mall' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO c FROM campaigns WHERE id = p_id AND status = 'pending' FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF NOT campaign_store_allowed(c.store_id) THEN
    RAISE EXCEPTION 'campaign_approve: this store may not send messages' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('campaign:' || coalesce(c.store_id::text, 'mall'), 0));
  sms_left := CASE WHEN c.store_id IS NULL THEN 1000000
    ELSE greatest(0, coalesce((SELECT promo_sms_monthly FROM store_permissions WHERE store_id = c.store_id), 0) - campaign_sms_used(c.store_id)) END;
  SELECT count(*) INTO total FROM campaign_audience(c.store_id);
  WITH people AS (
    SELECT a.customer_id, a.last_at,
           CASE WHEN p_bot AND EXISTS (SELECT 1 FROM customer_telegram t WHERE t.customer_id = a.customer_id AND t.telegram_id IS NOT NULL) THEN 'bot' ELSE 'sms' END AS channel
    FROM campaign_audience(c.store_id) a
  ), ranked AS (
    SELECT *, row_number() OVER (PARTITION BY channel ORDER BY last_at DESC, customer_id) AS n FROM people
  )
  INSERT INTO campaign_messages (campaign_id, store_id, customer_id, channel, parts)
  SELECT p_id, c.store_id, customer_id, channel, CASE WHEN channel = 'sms' THEN p_parts ELSE 1 END
  FROM ranked WHERE channel = 'bot' OR n * p_parts <= sms_left;
  GET DIAGNOSTICS made = ROW_COUNT;
  UPDATE campaigns SET status = 'approved', reviewed_by = app_user_id(), reviewed_at = now() AT TIME ZONE 'UTC', recipients = made, over_limit = total - made WHERE id = p_id;
  RETURN made;
END $$;
REVOKE ALL ON FUNCTION campaign_approve(uuid, boolean, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION campaign_approve(uuid, boolean, integer) TO db_app;
