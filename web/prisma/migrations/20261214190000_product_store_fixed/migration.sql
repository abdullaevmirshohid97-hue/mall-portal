-- A product never moves to another store (security review, Stage 2B).
-- Its photos carry a copy of store_id for RLS, and its original files live under
-- originals/<store_id>/; letting products.store_id change would leave both on the
-- old store (the old store could still manage the photos). Moving stock between
-- stores, if ever needed, will be a new product in the other store.
CREATE FUNCTION products_store_fixed() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.store_id IS DISTINCT FROM OLD.store_id THEN
    RAISE EXCEPTION 'products.store_id cannot change';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER products_store_fixed
  BEFORE UPDATE OF store_id ON products
  FOR EACH ROW EXECUTE FUNCTION products_store_fixed();
