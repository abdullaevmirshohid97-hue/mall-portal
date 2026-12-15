// Roles builder rules the database itself enforces (Stage 4 E1, F48).
// Run with: npm run test:db
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BUILTIN_ROLES, parseSections } from "@/lib/permissions";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const app = new Client({ connectionString: process.env.DATABASE_URL });
const run = randomUUID().slice(0, 8);
const userId = `role-user-${run}`;
let customRole = "";

/** One rolled-back transaction as db_app, as mall staff or not. */
async function asApp<T>(isMallStaff: boolean, work: () => Promise<T>): Promise<T> {
  await app.query("BEGIN");
  try {
    await app.query("SELECT set_config('app.is_mall_staff', $1, true)", [isMallStaff ? "true" : "false"]);
    return await work();
  } finally {
    await app.query("ROLLBACK");
  }
}

beforeAll(async () => {
  await owner.connect();
  await app.connect();
  const { rows } = await owner.query(
    `INSERT INTO roles (name, sections) VALUES ($1, $2) RETURNING id`,
    [{ uz: `Marketing ${run}` }, { catalog: "view" }],
  );
  customRole = rows[0].id;
  await owner.query(
    `INSERT INTO users (id, name, email, role, role_id, updated_at) VALUES ($1, 'R', $2, 'staff', $3, now())`,
    [userId, `${userId}@test.local`, customRole],
  );
});

afterAll(async () => {
  await owner.query(`DELETE FROM users WHERE id = $1`, [userId]);
  await owner.query(`DELETE FROM roles WHERE id = $1`, [customRole]);
  await Promise.all([owner.end(), app.end()]);
});

describe("roles (F48)", () => {
  it("the built-in roles in the database match BUILTIN_ROLES in the code", async () => {
    const { rows } = await owner.query(`SELECT system_key, sections FROM roles WHERE system_key IS NOT NULL`);
    const db = Object.fromEntries(rows.map((r) => [r.system_key, parseSections(r.sections)]));
    expect(db).toEqual(BUILTIN_ROLES);
  });

  it("a built-in role can be edited but not deleted or re-keyed", async () => {
    await expect(owner.query(`DELETE FROM roles WHERE system_key = 'analyst'`)).rejects.toThrow(/cannot be deleted/);
    await expect(owner.query(`UPDATE roles SET system_key = NULL WHERE system_key = 'analyst'`)).rejects.toThrow(/fixed/);
  });

  it("a role that people still have cannot be deleted", async () => {
    await expect(owner.query(`DELETE FROM roles WHERE id = $1`, [customRole])).rejects.toThrow(/foreign key/);
  });

  it("staff must have a role; the superadmin and tenants must not", async () => {
    await expect(owner.query(`UPDATE users SET role_id = NULL WHERE id = $1`, [userId])).rejects.toThrow(/users_staff_has_role/);
    await expect(owner.query(`UPDATE users SET role = 'tenant' WHERE id = $1`, [userId])).rejects.toThrow(/users_staff_has_role/);
  });

  it("the app reads roles without a context, but only mall staff write them (RLS)", async () => {
    await asApp(false, async () => {
      const { rowCount } = await app.query(`SELECT 1 FROM roles WHERE id = $1`, [customRole]);
      expect(rowCount).toBe(1);
      await expect(app.query(`INSERT INTO roles (name) VALUES ('{"uz":"x"}')`)).rejects.toThrow(/row-level security/);
    });
    await asApp(false, async () => {
      const { rowCount } = await app.query(`UPDATE roles SET sections = '{"map":"edit"}' WHERE id = $1`, [customRole]);
      expect(rowCount).toBe(0);
    });
    await asApp(true, async () => {
      const { rowCount } = await app.query(`UPDATE roles SET sections = '{"map":"edit"}' WHERE id = $1`, [customRole]);
      expect(rowCount).toBe(1);
    });
  });
});
