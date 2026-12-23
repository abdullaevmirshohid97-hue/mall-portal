-- Codex review of Stage 4 (PR #4): a redemption re-checks the store's promo
-- code switch. The app checks the switch when it loads the store (CodeActor),
-- but a use already in flight when the mall turned the switch off could still
-- pass: the trigger checked the code, not the store. Now the database refuses
-- every use (till or online, store or mall code) in a store whose switch is off.
CREATE OR REPLACE FUNCTION promo_redemptions_apply() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  c promo_codes%ROWTYPE;
BEGIN
  IF NOT store_can_promo_code(NEW.store_id) THEN
    RAISE EXCEPTION 'promo_redemptions: this store may not run promo codes' USING ERRCODE = 'check_violation';
  END IF;
  SELECT * INTO c FROM promo_codes WHERE id = NEW.code_id FOR UPDATE;
  IF c.store_id IS NOT NULL AND c.store_id <> NEW.store_id THEN
    RAISE EXCEPTION 'promo_redemptions: this code belongs to another store' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT c.active OR now() < c.starts_at OR now() >= c.ends_at THEN
    RAISE EXCEPTION 'promo_redemptions: this code is not valid now' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM set_config('app.promo_redeeming', 'on', true);
  UPDATE promo_codes SET uses = uses + 1, updated_at = now() WHERE id = c.id;
  PERFORM set_config('app.promo_redeeming', 'off', true);
  RETURN NEW;
END $$;
