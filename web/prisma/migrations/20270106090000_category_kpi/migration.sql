-- 1.2.0: a seller may have another KPI percent for some product categories (F42).
--   * store_staff_kpi: the exceptions; categories without a row use store_staff.kpi_percent;
--   * sale_items.kpi_percent: the percent a line was sold with, fixed like the sale itself.
--     Null = the sale's own percent (every line written before this release).

CREATE TABLE "store_staff_kpi" (
    "staff_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "percent" DECIMAL(5,2) NOT NULL,
    CONSTRAINT "store_staff_kpi_pkey" PRIMARY KEY ("staff_id", "category_id"),
    CONSTRAINT "store_staff_kpi_percent" CHECK ("percent" BETWEEN 0 AND 50)
);
CREATE INDEX "store_staff_kpi_store_id_idx" ON "store_staff_kpi"("store_id");
CREATE INDEX "store_staff_kpi_category_id_idx" ON "store_staff_kpi"("category_id");
ALTER TABLE "store_staff_kpi" ADD CONSTRAINT "store_staff_kpi_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "store_staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "store_staff_kpi" ADD CONSTRAINT "store_staff_kpi_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "store_staff_kpi" ADD CONSTRAINT "store_staff_kpi_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE store_staff_kpi ENABLE ROW LEVEL SECURITY;
-- Pay is the store's own business: the mall does not see it either (like store_staff).
CREATE POLICY store_staff_kpi_own ON store_staff_kpi FOR ALL
  USING (store_id = ANY (app_store_ids()))
  WITH CHECK (store_id = ANY (app_store_ids()) AND EXISTS (SELECT 1 FROM store_staff s WHERE s.id = staff_id AND s.store_id = store_staff_kpi.store_id));
REVOKE TRUNCATE ON store_staff_kpi FROM db_app;

ALTER TABLE "sale_items" ADD COLUMN "kpi_percent" DECIMAL(5,2);
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_kpi" CHECK ("kpi_percent" IS NULL OR "kpi_percent" BETWEEN 0 AND 50);

-- The KPI amount is no longer always "total x one percent". The row keeps the hard
-- bounds; the exact rule for a sale with one percent is checked at commit, when
-- the lines are there.
ALTER TABLE sales DROP CONSTRAINT sales_kpi;
ALTER TABLE sales ADD CONSTRAINT sales_kpi CHECK (
  (kpi_percent IS NULL) = (kpi_uzs IS NULL)
  AND (kpi_percent IS NULL OR (kpi_percent BETWEEN 0 AND 50 AND kpi_uzs BETWEEN 0 AND floor(total_uzs::numeric / 2))));

CREATE FUNCTION sales_kpi_check() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  lo numeric;
  hi numeric;
BEGIN
  IF NEW.kpi_uzs IS NULL THEN RETURN NULL; END IF;
  SELECT min(coalesce(i.kpi_percent, NEW.kpi_percent)), max(coalesce(i.kpi_percent, NEW.kpi_percent)) INTO lo, hi
    FROM sale_items i WHERE i.sale_id = NEW.id;
  lo := coalesce(lo, NEW.kpi_percent);
  hi := coalesce(hi, NEW.kpi_percent);
  -- Each percent group is rounded down, so a mixed sale may be a few so'm under the low bound.
  IF NEW.kpi_uzs > floor(NEW.total_uzs * hi / 100)
     OR NEW.kpi_uzs < floor(NEW.total_uzs * lo / 100) - (CASE WHEN lo = hi THEN 0 ELSE 200 END) THEN
    RAISE EXCEPTION 'sales: the KPI does not follow from the lines'' percents' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION sales_kpi_check() FROM PUBLIC, db_app;
CREATE CONSTRAINT TRIGGER sales_kpi_check
  AFTER INSERT ON sales DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION sales_kpi_check();
