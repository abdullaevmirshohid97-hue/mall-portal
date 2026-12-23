-- 1.4.0: promo messages to customers who asked for them (F33, S30).
--   * only customers who switched it on themselves; one tap switches it off;
--   * a store writes to its own customers, the mall to everybody subscribed;
--   * every text is approved by the mall before anything goes out;
--   * SMS costs money: each store has a monthly number set by the superadmin (0 = none).

ALTER TABLE "customers" ADD COLUMN "promo_opt_in_at" TIMESTAMP(3);
CREATE INDEX "customers_promo_opt_in_at_idx" ON "customers"("promo_opt_in_at");
ALTER TABLE "store_permissions" ADD COLUMN "promo_sms_monthly" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "store_permissions" ADD CONSTRAINT "store_permissions_promo_sms" CHECK ("promo_sms_monthly" BETWEEN 0 AND 100000);

CREATE TABLE "campaigns" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    -- Null = the mall's own message.
    "store_id" UUID,
    "body" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "review_note" TEXT,
    "created_by" TEXT,
    "reviewed_by" TEXT,
    "reviewed_at" TIMESTAMP(3),
    -- People the message was meant for and the ones left out by the monthly SMS number.
    "recipients" INTEGER NOT NULL DEFAULT 0,
    "over_limit" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "campaigns_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "campaigns_body" CHECK (char_length("body") BETWEEN 10 AND 200),
    CONSTRAINT "campaigns_status" CHECK ("status" IN ('pending', 'approved', 'rejected')),
    CONSTRAINT "campaigns_note" CHECK ("status" <> 'rejected' OR char_length(coalesce("review_note", '')) BETWEEN 3 AND 300)
);
CREATE INDEX "campaigns_store_id_created_at_idx" ON "campaigns"("store_id", "created_at");
CREATE INDEX "campaigns_status_created_at_idx" ON "campaigns"("status", "created_at");
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "campaign_messages" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "campaign_id" UUID NOT NULL,
    "store_id" UUID,
    "customer_id" UUID NOT NULL,
    "channel" TEXT NOT NULL,
    -- sending = handed to the provider; never tried again, so nobody gets it twice.
    "status" TEXT NOT NULL DEFAULT 'queued',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sent_at" TIMESTAMP(3),
    CONSTRAINT "campaign_messages_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "campaign_messages_channel" CHECK ("channel" IN ('sms', 'bot')),
    CONSTRAINT "campaign_messages_status" CHECK ("status" IN ('queued', 'sending', 'sent', 'failed', 'skipped'))
);
CREATE UNIQUE INDEX "campaign_messages_campaign_id_customer_id_key" ON "campaign_messages"("campaign_id", "customer_id");
CREATE INDEX "campaign_messages_status_channel_created_at_idx" ON "campaign_messages"("status", "channel", "created_at");
CREATE INDEX "campaign_messages_store_id_created_at_idx" ON "campaign_messages"("store_id", "created_at");
CREATE INDEX "campaign_messages_customer_id_idx" ON "campaign_messages"("customer_id");
ALTER TABLE "campaign_messages" ADD CONSTRAINT "campaign_messages_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "campaign_messages" ADD CONSTRAINT "campaign_messages_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "campaign_messages" ADD CONSTRAINT "campaign_messages_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The text never changes; only the mall decides, once.
CREATE FUNCTION campaigns_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending' OR NEW.recipients <> 0 OR NEW.reviewed_at IS NOT NULL THEN
      RAISE EXCEPTION 'campaigns: a new message waits for the mall' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF ROW(NEW.id, NEW.store_id, NEW.body, NEW.created_by, NEW.created_at) IS DISTINCT FROM ROW(OLD.id, OLD.store_id, OLD.body, OLD.created_by, OLD.created_at)
     OR (OLD.status <> 'pending' AND NEW.status <> OLD.status) THEN
    RAISE EXCEPTION 'campaigns: a message does not change' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT app_is_staff() THEN
    RAISE EXCEPTION 'campaigns: only the mall decides' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER campaigns_guard BEFORE INSERT OR UPDATE ON campaigns FOR EACH ROW EXECUTE FUNCTION campaigns_guard();
REVOKE ALL ON FUNCTION campaigns_guard() FROM PUBLIC, db_app;

ALTER TABLE campaigns ENABLE ROW LEVEL SECURITY;
CREATE POLICY campaigns_read ON campaigns FOR SELECT USING (app_is_staff() OR store_id = ANY (app_store_ids()));
CREATE POLICY campaigns_insert ON campaigns FOR INSERT WITH CHECK (CASE WHEN store_id IS NULL THEN app_is_staff() ELSE store_id = ANY (app_store_ids()) END);
CREATE POLICY campaigns_update ON campaigns FOR UPDATE USING (app_is_staff()) WITH CHECK (app_is_staff());
REVOKE DELETE, TRUNCATE ON campaigns FROM db_app;
-- Who received what is not shown to stores, only counts (campaign_counts below).
ALTER TABLE campaign_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY campaign_messages_staff ON campaign_messages FOR SELECT USING (app_is_staff());
CREATE POLICY campaign_messages_staff_update ON campaign_messages FOR UPDATE USING (app_is_staff()) WITH CHECK (app_is_staff());
REVOKE INSERT, DELETE, TRUNCATE ON campaign_messages FROM db_app;

-- Subscribed people a store (or the mall, p_store null) may write to.
CREATE FUNCTION campaign_audience(p_store uuid) RETURNS TABLE (customer_id uuid, last_at timestamp(3))
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT c.id, coalesce((SELECT max(s.created_at) FROM sales s WHERE s.customer_id = c.id AND (p_store IS NULL OR s.store_id = p_store)), c.created_at)
  FROM customers c
  WHERE c.promo_opt_in_at IS NOT NULL AND c.disabled_at IS NULL
    AND (p_store IS NULL
         OR EXISTS (SELECT 1 FROM sales s WHERE s.customer_id = c.id AND s.store_id = p_store)
         OR EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.id AND o.store_id = p_store))
$$;
REVOKE ALL ON FUNCTION campaign_audience(uuid) FROM PUBLIC, db_app;

-- SMS already used by a store in the current Tashkent month.
CREATE FUNCTION campaign_sms_used(p_store uuid) RETURNS integer
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT count(*)::int FROM campaign_messages
  WHERE store_id = p_store AND channel = 'sms' AND status <> 'skipped'
    AND created_at >= (date_trunc('month', now() AT TIME ZONE 'Asia/Tashkent') AT TIME ZONE 'Asia/Tashkent') AT TIME ZONE 'UTC'
$$;
REVOKE ALL ON FUNCTION campaign_sms_used(uuid) FROM PUBLIC, db_app;

-- For the store's page: how many people would get it and how many SMS are left. No names.
CREATE FUNCTION campaign_counts(p_store uuid) RETURNS TABLE (audience integer, sms_used integer, sms_monthly integer)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT (app_is_staff() OR p_store = ANY (app_store_ids())) THEN
    RAISE EXCEPTION 'campaign_counts: not your store' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY SELECT (SELECT count(*)::int FROM campaign_audience(p_store)),
    CASE WHEN p_store IS NULL THEN 0 ELSE campaign_sms_used(p_store) END,
    coalesce((SELECT promo_sms_monthly FROM store_permissions WHERE store_id = p_store), 0);
END $$;
REVOKE ALL ON FUNCTION campaign_counts(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION campaign_counts(uuid) TO db_app;

-- The mall approves: the messages are queued in one step. People with the bot get
-- it there for free; the rest by SMS, newest buyers first, up to the month's number.
CREATE FUNCTION campaign_approve(p_id uuid, p_bot boolean) RETURNS integer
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
  -- Two messages of one store approved at once must not both spend the last SMS.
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
  INSERT INTO campaign_messages (campaign_id, store_id, customer_id, channel)
  SELECT p_id, c.store_id, customer_id, channel FROM ranked WHERE channel = 'bot' OR n <= sms_left;
  GET DIAGNOSTICS made = ROW_COUNT;
  UPDATE campaigns SET status = 'approved', reviewed_by = app_user_id(), reviewed_at = now() AT TIME ZONE 'UTC', recipients = made, over_limit = total - made WHERE id = p_id;
  RETURN made;
END $$;
REVOKE ALL ON FUNCTION campaign_approve(uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION campaign_approve(uuid, boolean) TO db_app;

-- The Telegram address of messages the bot is about to send (customer_telegram is closed otherwise).
CREATE FUNCTION campaign_telegrams(p_ids uuid[]) RETURNS TABLE (customer_id uuid, telegram_id bigint)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT m.customer_id, t.telegram_id FROM campaign_messages m JOIN customer_telegram t ON t.customer_id = m.customer_id
  WHERE app_is_staff() AND m.id = ANY (p_ids) AND m.channel = 'bot' AND m.status = 'sending' AND t.telegram_id IS NOT NULL
$$;
REVOKE ALL ON FUNCTION campaign_telegrams(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION campaign_telegrams(uuid[]) TO db_app;
