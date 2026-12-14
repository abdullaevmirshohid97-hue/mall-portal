-- S20/S21: a role change (or an authz_version bump, e.g. after permissions change)
-- ends every session of that user at once, in the database itself, so no code
-- path can forget it. The user signs in again and gets a session for the new role.
CREATE FUNCTION revoke_sessions_on_authz_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role OR NEW.authz_version IS DISTINCT FROM OLD.authz_version THEN
    DELETE FROM sessions WHERE user_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER users_revoke_sessions_on_authz_change
AFTER UPDATE OF role, authz_version ON users
FOR EACH ROW EXECUTE FUNCTION revoke_sessions_on_authz_change();
