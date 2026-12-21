-- Stage 9: a stocktake line in one step. The counted number is compared with
-- the level under its row lock, so a sale between "read" and "write" cannot be
-- lost. The app role may not lock stock_levels itself (it has no UPDATE on it).
-- Returns the difference that was recorded (0 = nothing to record).
CREATE FUNCTION stock_count(p_store uuid, p_variant uuid, p_counted integer, p_reason text, p_actor text)
  RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  lvl record;
  delta integer;
BEGIN
  IF NOT (app_is_staff() OR p_store = ANY (app_store_ids())) THEN
    RAISE EXCEPTION 'stock_count: not your store' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_counted IS NULL OR p_counted < 0 OR p_counted > 1000000 THEN
    RAISE EXCEPTION 'stock_count: bad number' USING ERRCODE = 'check_violation';
  END IF;
  SELECT l.on_hand, l.reserved INTO lvl
    FROM stock_levels l JOIN product_variants v ON v.id = l.variant_id
    WHERE l.variant_id = p_variant AND v.store_id = p_store
    FOR UPDATE OF l;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'stock_count: variant of another store' USING ERRCODE = 'check_violation';
  END IF;
  delta := p_counted - lvl.on_hand;
  IF delta = 0 THEN
    RETURN 0;
  END IF;
  INSERT INTO stock_movements (store_id, variant_id, kind, qty, reason, actor_id)
  VALUES (p_store, p_variant, 'count', delta, p_reason, p_actor);
  RETURN delta;
END $$;
REVOKE ALL ON FUNCTION stock_count(uuid, uuid, integer, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION stock_count(uuid, uuid, integer, text, text) TO db_app;
