-- Stage 14 B (F33, S30): a store's own customer base.
-- The app role cannot read the customers table for a store (RLS lets only the
-- mall and the customer in). This function returns, for ONE store the caller
-- belongs to, the customers who bought or ordered there, with counts only for
-- that store. A store never learns about purchases in other stores.
CREATE FUNCTION store_customers(p_store uuid)
  RETURNS TABLE (
    id uuid,
    name text,
    phone text,
    orders integer,
    purchases integer,
    total_uzs bigint,
    last_at timestamp(3),
    returns integer,
    refunded_uzs bigint,
    reviews integer,
    avg_rating numeric
  )
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT (p_store = ANY (app_store_ids()) OR app_is_staff()) THEN
    RAISE EXCEPTION 'store_customers: not your store' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  WITH ids AS (
    SELECT o.customer_id AS cid FROM orders o WHERE o.store_id = p_store AND o.customer_id IS NOT NULL
    UNION
    SELECT s.customer_id FROM sales s WHERE s.store_id = p_store AND s.customer_id IS NOT NULL
  )
  SELECT c.id, c.name, c.phone,
    (SELECT count(*)::int FROM orders o WHERE o.store_id = p_store AND o.customer_id = c.id),
    (SELECT count(*)::int FROM sales s WHERE s.store_id = p_store AND s.customer_id = c.id),
    (SELECT coalesce(sum(s.total_uzs), 0)::bigint FROM sales s WHERE s.store_id = p_store AND s.customer_id = c.id),
    greatest(
      (SELECT max(s.created_at) FROM sales s WHERE s.store_id = p_store AND s.customer_id = c.id),
      (SELECT max(o.created_at) FROM orders o WHERE o.store_id = p_store AND o.customer_id = c.id)),
    (SELECT count(*)::int FROM returns r JOIN sales s ON s.id = r.sale_id WHERE r.store_id = p_store AND s.customer_id = c.id AND r.status = 'refunded'),
    (SELECT coalesce(sum(r.refund_uzs), 0)::bigint FROM returns r JOIN sales s ON s.id = r.sale_id WHERE r.store_id = p_store AND s.customer_id = c.id AND r.status = 'refunded'),
    (SELECT count(*)::int FROM reviews v WHERE v.store_id = p_store AND v.customer_id = c.id),
    (SELECT round(avg(v.rating), 1) FROM reviews v WHERE v.store_id = p_store AND v.customer_id = c.id)
  FROM customers c JOIN ids ON ids.cid = c.id
  WHERE c.disabled_at IS NULL;
END
$$;
REVOKE ALL ON FUNCTION store_customers(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION store_customers(uuid) TO db_app;
