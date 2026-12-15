-- Roles builder (Stage 4 E1; PRD F48, decisions 2026-12-15).
-- users.role becomes a kind: superadmin, staff (mall staff with a role row) or tenant.
-- What a staff member may do lives in roles.sections (section -> none/view/edit),
-- checked by the app on every request (src/lib/permissions.ts). RLS still needs only
-- "mall staff or not" (app.is_mall_staff), so no policy changes here.
-- The old content_manager and analyst become built-in roles with the same rights
-- (must match BUILTIN_ROLES in src/lib/permissions.ts).

-- CreateTable
CREATE TABLE "roles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "system_key" TEXT,
    "name" JSONB NOT NULL,
    "sections" JSONB NOT NULL DEFAULT '{}',
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "roles_system_key_key" ON "roles"("system_key");

-- AddForeignKey
ALTER TABLE "roles" ADD CONSTRAINT "roles_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "roles" ADD CONSTRAINT "roles_system_key_known"
  CHECK ("system_key" IS NULL OR "system_key" IN ('content_manager', 'analyst'));
ALTER TABLE "roles" ADD CONSTRAINT "roles_name_object" CHECK (jsonb_typeof("name") = 'object');
ALTER TABLE "roles" ADD CONSTRAINT "roles_sections_object" CHECK (jsonb_typeof("sections") = 'object');

INSERT INTO "roles" ("system_key", "name", "sections") VALUES
  ('content_manager',
   '{"uz": "Kontent menejer", "cy": "Контент менежер", "ru": "Контент-менеджер"}',
   '{"catalog": "edit", "moderation": "edit", "map": "edit"}'),
  ('analyst',
   '{"uz": "Analitik", "cy": "Аналитик", "ru": "Аналитик"}',
   '{"catalog": "view", "moderation": "none", "map": "view"}');

-- Built-in roles can be edited (their sections), never deleted or renamed into another key.
CREATE FUNCTION roles_guard() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND OLD.system_key IS NOT NULL THEN
    RAISE EXCEPTION 'built-in role % cannot be deleted', OLD.system_key USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.system_key IS DISTINCT FROM OLD.system_key THEN
    RAISE EXCEPTION 'system_key is fixed' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER roles_guard
  BEFORE UPDATE OR DELETE ON "roles"
  FOR EACH ROW EXECUTE FUNCTION roles_guard();

-- ---------------------------------------------------------------------------
-- users.role_id and the new kind enum
-- ---------------------------------------------------------------------------
ALTER TABLE "users" ADD COLUMN "role_id" UUID;
CREATE INDEX "users_role_id_idx" ON "users"("role_id");
-- A role in use cannot be deleted: move its people to another role first.
ALTER TABLE "users" ADD CONSTRAINT "users_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

UPDATE "users" u SET "role_id" = r."id"
  FROM "roles" r
  WHERE r."system_key" = u."role"::text;

-- The session trigger watches "role"; drop it while the column changes type.
DROP TRIGGER users_revoke_sessions_on_authz_change ON "users";

ALTER TYPE "staff_role" RENAME TO "staff_role_old";
CREATE TYPE "staff_role" AS ENUM ('superadmin', 'staff', 'tenant');
ALTER TABLE "users" ALTER COLUMN "role" DROP DEFAULT;
ALTER TABLE "users" ALTER COLUMN "role" TYPE "staff_role" USING (
  CASE "role"::text WHEN 'superadmin' THEN 'superadmin' WHEN 'tenant' THEN 'tenant' ELSE 'staff' END
)::"staff_role";
ALTER TABLE "users" ALTER COLUMN "role" SET DEFAULT 'tenant';
DROP TYPE "staff_role_old";

-- Staff always have a role; the superadmin and tenants never do.
ALTER TABLE "users" ADD CONSTRAINT "users_staff_has_role"
  CHECK (("role" = 'staff') = ("role_id" IS NOT NULL));

-- S20/S21: changing someone's role (kind or role row) ends their sessions at once.
-- Editing a role's sections does not: those are read on every request.
CREATE OR REPLACE FUNCTION revoke_sessions_on_authz_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role
     OR NEW.role_id IS DISTINCT FROM OLD.role_id
     OR NEW.authz_version IS DISTINCT FROM OLD.authz_version THEN
    DELETE FROM sessions WHERE user_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER users_revoke_sessions_on_authz_change
AFTER UPDATE OF role, role_id, authz_version ON users
FOR EACH ROW EXECUTE FUNCTION revoke_sessions_on_authz_change();

-- ---------------------------------------------------------------------------
-- Row-level security: role names and sections are not secret (the sign-in check
-- reads them before any request context exists); only mall staff write. The app
-- also lets only the superadmin write (canManageStaff).
-- ---------------------------------------------------------------------------
ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY roles_read ON roles FOR SELECT USING (true);
CREATE POLICY roles_insert ON roles FOR INSERT WITH CHECK (app_is_staff());
CREATE POLICY roles_update ON roles FOR UPDATE USING (app_is_staff()) WITH CHECK (app_is_staff());
CREATE POLICY roles_delete ON roles FOR DELETE USING (app_is_staff());
