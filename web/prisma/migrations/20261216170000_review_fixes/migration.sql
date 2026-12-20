-- Fixes from the independent review of Stage 4 (2026-12-16).

-- 1. A "promotions" section in roles: mall campaigns and promo codes were
--    under "catalog", so any catalog editor could make a mall-wide 90% code.
--    Existing roles get the level they had through "catalog", so nobody loses
--    or gains anything today; the superadmin can lower it in the role builder.
UPDATE "roles"
SET "sections" = "sections" || jsonb_build_object('promotions', COALESCE("sections"->>'catalog', 'none'))
WHERE NOT ("sections" ? 'promotions');

-- 2. A promotion the MALL hid stays hidden: the store may send it to review
--    again, but not publish it by itself (even a store without review).
ALTER TABLE "promotions" ADD COLUMN "hidden_by_mall" BOOLEAN NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION promotions_guard() RETURNS trigger
  LANGUAGE plpgsql AS $$
DECLARE
  row_store uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.store_id ELSE NEW.store_id END;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.store_id IS DISTINCT FROM OLD.store_id THEN
    RAISE EXCEPTION 'promotions: a promotion cannot move to another store' USING ERRCODE = 'check_violation';
  END IF;
  IF app_is_staff() THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  IF row_store IS NULL OR NOT store_can_promote(row_store) THEN
    RAISE EXCEPTION 'promotions: this store may not run promotions' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  IF (TG_OP = 'INSERT' AND NEW.review_note IS NOT NULL)
     OR (TG_OP = 'UPDATE' AND NEW.review_note IS DISTINCT FROM OLD.review_note AND NEW.review_note IS NOT NULL) THEN
    RAISE EXCEPTION 'promotions: only the mall writes a review note' USING ERRCODE = 'check_violation';
  END IF;
  IF (TG_OP = 'INSERT' AND NEW.hidden_by_mall)
     OR (TG_OP = 'UPDATE' AND NEW.hidden_by_mall IS DISTINCT FROM OLD.hidden_by_mall) THEN
    RAISE EXCEPTION 'promotions: only the mall hides or releases a promotion' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.hidden_by_mall AND NEW.status = 'published' THEN
    RAISE EXCEPTION 'promotions: this promotion needs mall review' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.status = 'published' AND store_requires_review(NEW.store_id) AND (
       TG_OP = 'INSERT'
       OR OLD.status <> 'published'
       OR NEW.title IS DISTINCT FROM OLD.title OR NEW.terms IS DISTINCT FROM OLD.terms
       OR NEW.starts_at IS DISTINCT FROM OLD.starts_at OR NEW.ends_at IS DISTINCT FROM OLD.ends_at
       OR NEW.banner_id IS DISTINCT FROM OLD.banner_id) THEN
    RAISE EXCEPTION 'promotions: this promotion needs mall review' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

-- 3. The "redeeming" flag is a plain setting any session can SET; trust it
--    only inside the redemption trigger, which runs as the table owner.
CREATE OR REPLACE FUNCTION promo_codes_guard() RETURNS trigger
  LANGUAGE plpgsql AS $$
DECLARE
  row_store uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.store_id ELSE NEW.store_id END;
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.store_id IS DISTINCT FROM OLD.store_id OR NEW.code IS DISTINCT FROM OLD.code) THEN
    RAISE EXCEPTION 'promo_codes: a code cannot change its text or store' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'UPDATE'
     AND current_setting('app.promo_redeeming', true) = 'on'
     AND current_user = (SELECT pg_get_userbyid(relowner) FROM pg_class WHERE oid = 'promo_codes'::regclass) THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.uses IS DISTINCT FROM OLD.uses THEN
    RAISE EXCEPTION 'promo_codes: uses change only with a redemption' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'INSERT' AND NEW.uses <> 0 THEN
    RAISE EXCEPTION 'promo_codes: a new code has no uses' USING ERRCODE = 'check_violation';
  END IF;
  IF app_is_staff() THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  IF row_store IS NULL OR NOT store_can_promo_code(row_store) THEN
    RAISE EXCEPTION 'promo_codes: this store may not run promo codes' USING ERRCODE = 'check_violation';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;

-- 4. A code links only to a promotion of the same owner: a store code to that
--    store's promotion, a mall code to a mall campaign. Otherwise a store could
--    put its code on another store's promotion page.
--    SECURITY DEFINER: reads the real owner, not what RLS shows this session.
CREATE FUNCTION promo_codes_promotion_owner() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  found boolean;
  owner_store uuid;
BEGIN
  IF NEW.promotion_id IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT true, store_id INTO found, owner_store FROM promotions WHERE id = NEW.promotion_id;
  IF found IS NULL OR owner_store IS DISTINCT FROM NEW.store_id THEN
    RAISE EXCEPTION 'promo_codes: the promotion belongs to someone else' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER promo_codes_promotion_owner
  BEFORE INSERT OR UPDATE OF promotion_id ON promo_codes
  FOR EACH ROW EXECUTE FUNCTION promo_codes_promotion_owner();
