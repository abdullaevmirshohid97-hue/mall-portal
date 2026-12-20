-- Audit log page (Stage 7 B; PRD F11, S7, S25).
-- audit_log_verify() stays closed to the app role (it reads every row as the
-- owner). The page calls audit_log_check(), which runs it only for a signed-in,
-- active superadmin (app.user_id is set from the server-side session).
CREATE FUNCTION audit_log_check() RETURNS TABLE (broken_id bigint, total bigint)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM users WHERE id = app_user_id() AND role = 'superadmin' AND disabled_at IS NULL) THEN
    RAISE EXCEPTION 'audit_log_check: superadmin only' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY SELECT audit_log_verify(), (SELECT count(*) FROM audit_log);
END $$;
REVOKE ALL ON FUNCTION audit_log_check() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION audit_log_check() TO db_app;

-- The page filters by time and by who did it.
CREATE INDEX "audit_log_at_idx" ON "audit_log"("at");
CREATE INDEX "audit_log_actor_id_idx" ON "audit_log"("actor_id");
