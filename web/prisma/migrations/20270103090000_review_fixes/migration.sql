-- S18 independent review fixes (Stage 14 D).

-- 1) A typed phone at the till no longer links a registered customer (anyone
--    could type any number and probe who is registered); the lookup goes away.
DROP FUNCTION IF EXISTS customer_by_phone(text);

-- 2) A customer (site session, no store, not mall staff) may only withdraw their
--    own request or add its photo — never approve or refund it, even if the app
--    had a bug. Runs next to returns_guard, which keeps all other rules.
CREATE FUNCTION returns_customer_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  n returns;
BEGIN
  IF app_customer_id() IS NULL OR cardinality(app_store_ids()) > 0 OR app_is_staff() THEN
    RETURN NEW;
  END IF;
  IF NEW.status <> OLD.status AND NOT (OLD.status = 'requested' AND NEW.status = 'withdrawn') THEN
    RAISE EXCEPTION 'returns: a customer may only withdraw a request' USING ERRCODE = 'insufficient_privilege';
  END IF;
  n := NEW;
  n.status := OLD.status;
  n.photo_id := OLD.photo_id;
  n.updated_at := OLD.updated_at;
  IF ROW(n.*) IS DISTINCT FROM ROW(OLD.*) THEN
    RAISE EXCEPTION 'returns: a customer may only withdraw a request or add its photo' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION returns_customer_guard() FROM PUBLIC;
CREATE TRIGGER returns_customer_guard BEFORE UPDATE ON returns FOR EACH ROW EXECUTE FUNCTION returns_customer_guard();
