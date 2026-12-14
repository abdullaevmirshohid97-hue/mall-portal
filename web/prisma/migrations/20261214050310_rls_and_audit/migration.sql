-- Stage 1 B: second layer of tenant isolation (RLS) and the append-only audit log.
-- docs/ARCHITECTURE.md 5.0 (RBAC va tenant isolation), checklist S23 and S25.
-- The app (role db_app) is not the table owner and has no BYPASSRLS, so these policies apply to it.
-- Authorization is still checked in the server code first; RLS catches mistakes in that code.

-- ---------------------------------------------------------------------------
-- 1. Request context, set per transaction by src/server/db.ts (set_config(..., true))
-- ---------------------------------------------------------------------------
CREATE FUNCTION app_user_id() RETURNS text
  LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.user_id', true), '') $$;

CREATE FUNCTION app_is_staff() RETURNS boolean
  LANGUAGE sql STABLE
  AS $$ SELECT coalesce(nullif(current_setting('app.is_mall_staff', true), '')::boolean, false) $$;

CREATE FUNCTION app_store_ids() RETURNS uuid[]
  LANGUAGE sql STABLE
  AS $$ SELECT coalesce(nullif(current_setting('app.store_ids', true), '')::uuid[], '{}'::uuid[]) $$;

-- The app never touches Prisma's migration history.
-- (The table does not exist in Prisma's temporary shadow database, hence the check.)
DO $$
BEGIN
  IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
    REVOKE ALL ON TABLE public._prisma_migrations FROM db_app;
  END IF;
END
$$;

-- ---------------------------------------------------------------------------
-- 2. Row-level security
--    Public visitors: no context -> only published rows.
--    Mall staff (app.is_mall_staff = true): everything.
--    Store staff: rows of their own stores (app.store_ids).
-- ---------------------------------------------------------------------------
ALTER TABLE stores ENABLE ROW LEVEL SECURITY;
CREATE POLICY stores_read ON stores FOR SELECT
  USING (status = 'published' OR app_is_staff() OR id = ANY (app_store_ids()));
CREATE POLICY stores_staff_write ON stores FOR ALL
  USING (app_is_staff()) WITH CHECK (app_is_staff());
CREATE POLICY stores_tenant_update ON stores FOR UPDATE
  USING (id = ANY (app_store_ids())) WITH CHECK (id = ANY (app_store_ids()));

ALTER TABLE store_members ENABLE ROW LEVEL SECURITY;
CREATE POLICY store_members_read ON store_members FOR SELECT
  USING (app_is_staff() OR store_id = ANY (app_store_ids()) OR user_id = app_user_id());
CREATE POLICY store_members_staff_write ON store_members FOR ALL
  USING (app_is_staff()) WITH CHECK (app_is_staff());

ALTER TABLE store_permissions ENABLE ROW LEVEL SECURITY;
CREATE POLICY store_permissions_read ON store_permissions FOR SELECT
  USING (app_is_staff() OR store_id = ANY (app_store_ids()));
CREATE POLICY store_permissions_staff_write ON store_permissions FOR ALL
  USING (app_is_staff()) WITH CHECK (app_is_staff());

ALTER TABLE store_categories ENABLE ROW LEVEL SECURITY;
CREATE POLICY store_categories_read ON store_categories FOR SELECT USING (true);
CREATE POLICY store_categories_write ON store_categories FOR ALL
  USING (app_is_staff() OR store_id = ANY (app_store_ids()))
  WITH CHECK (app_is_staff() OR store_id = ANY (app_store_ids()));

ALTER TABLE promotions ENABLE ROW LEVEL SECURITY;
CREATE POLICY promotions_read ON promotions FOR SELECT
  USING (
    (status = 'published' AND now() BETWEEN starts_at AND ends_at)
    OR app_is_staff()
    OR store_id = ANY (app_store_ids())
  );
CREATE POLICY promotions_write ON promotions FOR ALL
  USING (app_is_staff() OR store_id = ANY (app_store_ids()))
  WITH CHECK (app_is_staff() OR store_id = ANY (app_store_ids()));

ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
CREATE POLICY categories_read ON categories FOR SELECT USING (true);
CREATE POLICY categories_staff_write ON categories FOR ALL
  USING (app_is_staff()) WITH CHECK (app_is_staff());

ALTER TABLE floors ENABLE ROW LEVEL SECURITY;
CREATE POLICY floors_read ON floors FOR SELECT USING (true);
CREATE POLICY floors_staff_write ON floors FOR ALL
  USING (app_is_staff()) WITH CHECK (app_is_staff());

ALTER TABLE map_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY map_versions_read ON map_versions FOR SELECT
  USING (status = 'published' OR app_is_staff());
CREATE POLICY map_versions_staff_write ON map_versions FOR ALL
  USING (app_is_staff()) WITH CHECK (app_is_staff());

ALTER TABLE zones ENABLE ROW LEVEL SECURITY;
CREATE POLICY zones_read ON zones FOR SELECT
  USING (
    app_is_staff()
    OR EXISTS (SELECT 1 FROM map_versions mv WHERE mv.id = map_version_id AND mv.status = 'published')
  );
CREATE POLICY zones_staff_write ON zones FOR ALL
  USING (app_is_staff()) WITH CHECK (app_is_staff());

-- users: no RLS. Login must look users up before any context exists;
-- access to this table goes only through the auth layer (Stage 1 C).

-- ---------------------------------------------------------------------------
-- 3. Append-only audit log with a hash chain
-- ---------------------------------------------------------------------------
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE audit_log FROM db_app;

ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY audit_log_insert ON audit_log FOR INSERT WITH CHECK (true);
CREATE POLICY audit_log_read ON audit_log FOR SELECT
  USING (app_is_staff() OR store_id = ANY (app_store_ids()));

-- Deterministic hash of one row (epoch for the time, so the session time zone does not matter).
CREATE FUNCTION audit_log_row_hash(prev text, r audit_log) RETURNS text
  LANGUAGE sql IMMUTABLE
  AS $$
    SELECT encode(sha256(convert_to(concat_ws('|',
      coalesce(prev, ''), r.id::text, extract(epoch FROM r.at)::text,
      coalesce(r.actor_id, ''), r.actor_kind, r.action, r.entity,
      coalesce(r.entity_id, ''), coalesce(r.store_id::text, ''),
      coalesce(r.before::text, ''), coalesce(r.after::text, ''), coalesce(r.ip, '')
    ), 'UTF8')), 'hex')
  $$;

-- SECURITY DEFINER: runs as the owner, so it sees the last row even when the
-- caller's RLS context hides other stores' rows. The advisory lock serializes
-- inserts, and the id is taken after the lock, so id order = chain order.
CREATE FUNCTION audit_log_chain() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
DECLARE
  last_hash text;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('audit_log_chain'));
  NEW.id := nextval(pg_get_serial_sequence('audit_log', 'id'));
  SELECT hash INTO last_hash FROM audit_log ORDER BY id DESC LIMIT 1;
  NEW.prev_hash := last_hash;
  NEW.hash := audit_log_row_hash(last_hash, NEW);
  RETURN NEW;
END
$$;

CREATE TRIGGER audit_log_chain BEFORE INSERT ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_chain();

CREATE FUNCTION audit_log_immutable() RETURNS trigger
  LANGUAGE plpgsql
  AS $$ BEGIN RAISE EXCEPTION 'audit_log is append-only'; END $$;

CREATE TRIGGER audit_log_no_update_delete BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_immutable();
CREATE TRIGGER audit_log_no_truncate BEFORE TRUNCATE ON audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION audit_log_immutable();

-- Returns the id of the first row whose hash does not match, or NULL if the chain is intact.
CREATE FUNCTION audit_log_verify() RETURNS bigint
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
DECLARE
  r audit_log;
  prev text := NULL;
BEGIN
  FOR r IN SELECT * FROM audit_log ORDER BY id LOOP
    IF r.prev_hash IS DISTINCT FROM prev OR r.hash <> audit_log_row_hash(prev, r) THEN
      RETURN r.id;
    END IF;
    prev := r.hash;
  END LOOP;
  RETURN NULL;
END
$$;
REVOKE ALL ON FUNCTION audit_log_verify() FROM PUBLIC, db_app;
