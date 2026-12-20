// Integration tests for the audit log page (Stage 7 B; F11, S7, S25) against the
// local Postgres. Run with: npm run test:db
// What they protect:
//   * only the superadmin opens the log (other staff get null);
//   * filters by who, what and store, and the "older" pages do not overlap;
//   * audit_log_check() runs only for an active superadmin in the database too;
//   * a row changed behind the app's back (triggers off) breaks the chain check.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseAuditFilter } from "@/lib/audit";
import { SUPERADMIN_ACCESS, accessFor } from "@/lib/permissions";
import { prisma, withDbContext } from "./db";
import { checkAuditChain, listAudit } from "./audit";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 6);
const ids = { boss: `aub-${run}`, staff: `aus-${run}` };
const boss = { userId: ids.boss, access: SUPERADMIN_ACCESS };
const staff = { userId: ids.staff, access: accessFor("staff", { catalog: "edit", analytics: "view" }) };
const store = randomUUID();

beforeAll(async () => {
  await owner.connect();
  await owner.query(`INSERT INTO users (id, name, email, role, updated_at) VALUES ($1, 'Audit Boss', $2, 'superadmin', now())`, [ids.boss, `${ids.boss}@test.local`]);
  await owner.query(`INSERT INTO users (id, name, email, role, updated_at) VALUES ($1, 'Audit Staff', $2, 'tenant', now())`, [ids.staff, `${ids.staff}@test.local`]);
  await owner.query(`INSERT INTO stores (id, slug, name, status, updated_at) VALUES ($1, $2, $3, 'draft', now())`, [store, `audit-${run}`, { uz: `Audit ${run}` }]);
  for (let i = 0; i < 3; i++) {
    await owner.query(`INSERT INTO audit_log (actor_id, actor_kind, action, entity, entity_id, store_id, after) VALUES ($1, 'staff', 'test.audit', 'store', $2, $3, $4)`, [
      ids.boss,
      `${run}-${i}`,
      store,
      { n: i },
    ]);
  }
});

afterAll(async () => {
  // audit_log rows stay (append-only by design); the users and the store go.
  await owner.query("DELETE FROM stores WHERE id = $1", [store]);
  await owner.query("DELETE FROM users WHERE id = ANY($1::text[])", [Object.values(ids)]);
  await owner.end();
  await prisma.$disconnect();
});

describe("audit log page", () => {
  it("only the superadmin opens it; filters by who, what and store", async () => {
    expect(await listAudit(staff, parseAuditFilter({}))).toBeNull();
    const page = await listAudit(boss, parseAuditFilter({ actor: ids.boss, action: "test.audit", store }));
    expect(page!.rows.map((r) => r.entityId)).toEqual([`${run}-2`, `${run}-1`, `${run}-0`]);
    expect(page!.people.get(ids.boss)?.name).toBe("Audit Boss");
    expect(page!.entities).toContain("store");
    expect(page!.next).toBeNull();
    const none = await listAudit(boss, parseAuditFilter({ actor: ids.boss, entity: "product" }));
    expect(none!.rows).toHaveLength(0);
  });

  it("older pages continue where the last one stopped", async () => {
    const all = await listAudit(boss, parseAuditFilter({ actor: ids.boss }));
    const older = await listAudit(boss, parseAuditFilter({ actor: ids.boss, before: all!.rows[0]!.id }));
    expect(older!.rows.map((r) => r.id)).toEqual(all!.rows.slice(1).map((r) => r.id));
  });

  it("the chain check runs only for an active superadmin", async () => {
    expect(await checkAuditChain(staff)).toBeNull();
    // Even if the app forgot its own check, the database refuses a non-superadmin.
    await expect(
      withDbContext({ userId: ids.staff, storeIds: [], isMallStaff: true }, (tx) => tx.$queryRaw`SELECT * FROM audit_log_check()`),
    ).rejects.toThrow(/superadmin only/);
    const r = await checkAuditChain(boss);
    expect(r).toMatchObject({ ok: true, brokenId: null });
    expect(r!.total).toBeGreaterThanOrEqual(3);
  });

  it("a row changed behind the app's back breaks the chain (rolled back afterwards)", async () => {
    const { rows } = await owner.query("SELECT id FROM audit_log WHERE entity_id = $1", [`${run}-1`]);
    await owner.query("BEGIN");
    try {
      await owner.query("ALTER TABLE audit_log DISABLE TRIGGER audit_log_no_update_delete");
      await owner.query(`UPDATE audit_log SET after = '{"n": 999}' WHERE id = $1`, [rows[0].id]);
      await owner.query("SELECT set_config('app.user_id', $1, true)", [ids.boss]);
      const check = await owner.query("SELECT * FROM audit_log_check()");
      expect(String(check.rows[0].broken_id)).toBe(String(rows[0].id));
    } finally {
      await owner.query("ROLLBACK");
    }
    expect((await checkAuditChain(boss))!.ok).toBe(true);
  });
});
