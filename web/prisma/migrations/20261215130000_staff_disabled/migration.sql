-- Staff management (Stage 4 E2, F48): the superadmin can take a staff member's
-- access away without deleting the account (the audit log keeps pointing at it).
-- A disabled account cannot sign in (auth-options.ts) and loses its sessions now.
ALTER TABLE "users" ADD COLUMN "disabled_at" TIMESTAMP(3);

CREATE OR REPLACE FUNCTION revoke_sessions_on_authz_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role
     OR NEW.role_id IS DISTINCT FROM OLD.role_id
     OR NEW.authz_version IS DISTINCT FROM OLD.authz_version
     OR (NEW.disabled_at IS NOT NULL AND OLD.disabled_at IS NULL) THEN
    DELETE FROM sessions WHERE user_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER users_revoke_sessions_on_authz_change ON users;
CREATE TRIGGER users_revoke_sessions_on_authz_change
AFTER UPDATE OF role, role_id, authz_version, disabled_at ON users
FOR EACH ROW EXECUTE FUNCTION revoke_sessions_on_authz_change();
