-- Telegram bot: a store account linked to a Telegram user (Stage 6 D; F8, F29).
-- The tenant makes a one-time link in the cabinet (random 24 characters, only
-- its SHA-256 is stored, 15 minutes); the bot sends it back with the Telegram
-- user id it came from. Permissions are never stored here: the web side reads
-- the user, membership and store_permissions on every bot request (S20).
--   telegram_links       one Telegram user per account and one account per Telegram user
--   telegram_link_codes  at most one open code per account
-- The bot service has no database access at all (S24); the internal API calls
-- the SECURITY DEFINER functions below as db_app.

CREATE TABLE "telegram_links" (
    "user_id" TEXT NOT NULL,
    "telegram_id" BIGINT NOT NULL,
    "linked_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "telegram_links_pkey" PRIMARY KEY ("user_id")
);
CREATE UNIQUE INDEX "telegram_links_telegram_id_key" ON "telegram_links"("telegram_id");
ALTER TABLE "telegram_links" ADD CONSTRAINT "telegram_links_telegram_id" CHECK ("telegram_id" > 0);
ALTER TABLE "telegram_links" ADD CONSTRAINT "telegram_links_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "telegram_link_codes" (
    "user_id" TEXT NOT NULL,
    "code_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "telegram_link_codes_pkey" PRIMARY KEY ("user_id")
);
CREATE UNIQUE INDEX "telegram_link_codes_code_hash_key" ON "telegram_link_codes"("code_hash");
ALTER TABLE "telegram_link_codes" ADD CONSTRAINT "telegram_link_codes_hash" CHECK ("code_hash" ~ '^[0-9a-f]{64}$');
ALTER TABLE "telegram_link_codes" ADD CONSTRAINT "telegram_link_codes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A signed-in account sees and removes only its own link and code.
ALTER TABLE telegram_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY telegram_links_own_read ON telegram_links FOR SELECT USING (user_id = app_user_id());
CREATE POLICY telegram_links_own_delete ON telegram_links FOR DELETE USING (user_id = app_user_id());
ALTER TABLE telegram_link_codes ENABLE ROW LEVEL SECURITY;
CREATE POLICY telegram_link_codes_own ON telegram_link_codes FOR ALL
  USING (user_id = app_user_id()) WITH CHECK (user_id = app_user_id());

-- The bot brings a code back: the code is used up, the Telegram user is linked
-- to its account (an older link of either side is replaced). NULL: no such
-- open code.
CREATE FUNCTION telegram_link_claim(p_code_hash text, p_telegram_id bigint)
  RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  u text;
BEGIN
  IF p_telegram_id IS NULL OR p_telegram_id <= 0 THEN RETURN NULL; END IF;
  DELETE FROM telegram_link_codes WHERE code_hash = p_code_hash AND expires_at > now() RETURNING user_id INTO u;
  IF u IS NULL THEN RETURN NULL; END IF;
  DELETE FROM telegram_links WHERE telegram_id = p_telegram_id OR user_id = u;
  INSERT INTO telegram_links (user_id, telegram_id) VALUES (u, p_telegram_id);
  RETURN u;
END $$;

-- Which account a Telegram user is linked to (NULL: none).
CREATE FUNCTION telegram_user_of(p_telegram_id bigint)
  RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$ SELECT user_id FROM telegram_links WHERE telegram_id = p_telegram_id $$;

-- "/unlink" in the bot.
CREATE FUNCTION telegram_unlink(p_telegram_id bigint)
  RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  DELETE FROM telegram_links WHERE telegram_id = p_telegram_id;
  RETURN FOUND;
END $$;

REVOKE ALL ON FUNCTION telegram_link_claim(text, bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION telegram_user_of(bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION telegram_unlink(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION telegram_link_claim(text, bigint) TO db_app;
GRANT EXECUTE ON FUNCTION telegram_user_of(bigint) TO db_app;
GRANT EXECUTE ON FUNCTION telegram_unlink(bigint) TO db_app;
