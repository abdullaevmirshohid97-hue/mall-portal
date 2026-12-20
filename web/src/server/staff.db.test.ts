// "Xodimlar va rollar" service (Stage 4 E2, F48) against the local Postgres.
// Run with: npm run test:db
import "dotenv/config";
import { BUILTIN_ROLES, SUPERADMIN_ACCESS, accessFor } from "@/lib/permissions";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createRole, deleteRole, getRole, listRoles, listStaff, setStaffDisabled, setStaffRole, updateRole, type Actor } from "./staff";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 8);
const bossId = `boss-${run}`;
const workerId = `worker-${run}`;
const boss: Actor = { userId: bossId, access: SUPERADMIN_ACCESS };
const editor: Actor = { userId: `editor-${run}`, access: accessFor("staff", BUILTIN_ROLES.content_manager) };
const name = { uz: `Marketing ${run}`, cy: `Маркетинг ${run}`, ru: `Маркетинг ${run}` };
let analystRole = "";
const created: string[] = [];

beforeAll(async () => {
  await owner.connect();
  analystRole = (await owner.query(`SELECT id FROM roles WHERE system_key = 'analyst'`)).rows[0].id;
  await owner.query(
    `INSERT INTO users (id, name, email, role, role_id, updated_at) VALUES
       ($1, 'Boss', $3, 'superadmin', NULL, now()),
       ($2, 'Worker', $4, 'staff', $5, now())`,
    [bossId, workerId, `${bossId}@test.local`, `${workerId}@test.local`, analystRole],
  );
});

afterAll(async () => {
  await owner.query(`DELETE FROM users WHERE id = ANY($1)`, [[bossId, workerId]]);
  if (created.length) await owner.query(`DELETE FROM roles WHERE id = ANY($1::uuid[])`, [created]);
  await owner.end();
});

describe("roles", () => {
  it("only the superadmin sees and changes roles", async () => {
    expect(await listRoles(editor)).toBeNull();
    expect(await listStaff(editor)).toBeNull();
    expect(await createRole(editor, { name, sections: {} })).toEqual({ ok: false, errors: { _form: "forbidden" } });
    expect(await setStaffRole(editor, workerId, analystRole)).toEqual({ ok: false, errors: { _form: "forbidden" } });
  });

  it("creates a role, edits it and writes both to the audit log", async () => {
    const res = await createRole(boss, { name, sections: { catalog: "view", map: "edit" } });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    created.push(res.id);
    expect((await getRole(boss, res.id))?.sections).toEqual({ catalog: "view", moderation: "none", map: "edit", promotions: "none", screens: "none", analytics: "none" });

    expect(await updateRole(boss, res.id, { name, sections: { catalog: "edit", moderation: "bogus" } })).toEqual({
      ok: false,
      errors: { "sections.moderation": "invalid" },
    });
    expect((await updateRole(boss, res.id, { name, sections: { catalog: "edit" } })).ok).toBe(true);
    expect((await getRole(boss, res.id))?.sections).toEqual({ catalog: "edit", moderation: "none", map: "none", promotions: "none", screens: "none", analytics: "none" });

    const { rows } = await owner.query(`SELECT action FROM audit_log WHERE entity_id = $1 ORDER BY id`, [res.id]);
    expect(rows.map((r) => r.action)).toEqual(["role.create", "role.update"]);
  });

  it("moves a staff member to another role, which ends their sessions", async () => {
    const role = created[0];
    await owner.query(
      `INSERT INTO sessions (id, token, expires_at, user_id, area, updated_at) VALUES ($1, $1, now() + interval '1 hour', $2, 'admin', now())`,
      [`s-${run}`, workerId],
    );
    expect(await setStaffRole(boss, workerId, role)).toEqual({ ok: true, id: workerId });
    const user = await owner.query(`SELECT role_id FROM users WHERE id = $1`, [workerId]);
    expect(user.rows[0].role_id).toBe(role);
    expect((await owner.query(`SELECT 1 FROM sessions WHERE user_id = $1`, [workerId])).rowCount).toBe(0);
    expect((await listStaff(boss))?.find((p) => p.id === workerId)?.roleName).toEqual(name);
  });

  it("refuses an unknown role, the superadmin, yourself and tenants as targets", async () => {
    expect(await setStaffRole(boss, workerId, randomUUID())).toEqual({ ok: false, errors: { roleId: "invalid" } });
    expect(await setStaffRole(boss, workerId, "x")).toEqual({ ok: false, errors: { roleId: "invalid" } });
    expect(await setStaffRole(boss, bossId, analystRole)).toEqual({ ok: false, errors: { _form: "notFound" } });
    expect(await setStaffDisabled(boss, bossId, true)).toEqual({ ok: false, errors: { _form: "notFound" } });
  });

  it("does not delete a built-in role or a role still in use", async () => {
    expect(await deleteRole(boss, analystRole)).toEqual({ ok: false, errors: { _form: "roleBuiltIn" } });
    expect(await deleteRole(boss, created[0])).toEqual({ ok: false, errors: { _form: "roleInUse" } });
    await setStaffRole(boss, workerId, analystRole);
    expect(await deleteRole(boss, created[0])).toEqual({ ok: true, id: created[0] });
    expect(await getRole(boss, created.pop()!)).toBeNull();
  });
});

describe("access on and off", () => {
  it("disabling ends sessions and is shown in the list; enabling gives access back", async () => {
    await owner.query(
      `INSERT INTO sessions (id, token, expires_at, user_id, area, updated_at) VALUES ($1, $1, now() + interval '1 hour', $2, 'admin', now())`,
      [`d-${run}`, workerId],
    );
    expect(await setStaffDisabled(boss, workerId, true)).toEqual({ ok: true, id: workerId });
    expect((await owner.query(`SELECT 1 FROM sessions WHERE user_id = $1`, [workerId])).rowCount).toBe(0);
    expect((await listStaff(boss))?.find((p) => p.id === workerId)?.disabled).toBe(true);
    expect(await setStaffDisabled(boss, workerId, false)).toEqual({ ok: true, id: workerId });
    expect((await listStaff(boss))?.find((p) => p.id === workerId)?.disabled).toBe(false);
  });
});
