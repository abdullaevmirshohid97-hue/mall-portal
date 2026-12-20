-- Stage 6 review: two codes claimed at the same moment by the same Telegram
-- user both passed the DELETE and the second INSERT hit the unique index (500).
-- The insert now replaces the other link instead.
CREATE OR REPLACE FUNCTION telegram_link_claim(p_code_hash text, p_telegram_id bigint)
  RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  u text;
BEGIN
  IF p_telegram_id IS NULL OR p_telegram_id <= 0 THEN RETURN NULL; END IF;
  DELETE FROM telegram_link_codes WHERE code_hash = p_code_hash AND expires_at > now() RETURNING user_id INTO u;
  IF u IS NULL THEN RETURN NULL; END IF;
  DELETE FROM telegram_links WHERE user_id = u AND telegram_id <> p_telegram_id;
  INSERT INTO telegram_links (user_id, telegram_id) VALUES (u, p_telegram_id)
  ON CONFLICT (telegram_id) DO UPDATE SET user_id = EXCLUDED.user_id, linked_at = now();
  RETURN u;
END $$;
REVOKE ALL ON FUNCTION telegram_link_claim(text, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION telegram_link_claim(text, bigint) TO db_app;
