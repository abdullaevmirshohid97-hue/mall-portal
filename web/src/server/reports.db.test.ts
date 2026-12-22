// Integration tests for reports (Stage 14; F26, F33, S30) against the local Postgres.
// Run with: npm run test:db
// What they protect:
//   * a store sees only its own customers, with numbers only from its own sales
//     (store_customers() refuses another store's id);
//   * customer export needs the mall's canExportCustomers, and is audited;
//   * the journal and the mall overview add up the same sales;
//   * only mall staff with the analytics right get the mall overview.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SUPERADMIN_ACCESS, type Access } from "@/lib/permissions";
import { parsePeriod } from "@/lib/reports";
import { withDbContext } from "./db";
import { dropTestStore } from "./test-cleanup";
import { mallOverview, salesJournal, salesJournalExport, storeCustomers, storeCustomersExport, type ReportActor } from "./reports";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 6);
const A = randomUUID();
const B = randomUUID();
const user = `rp-${run}`;
const actorA: ReportActor = { userId: user, storeId: A, storeName: "A", enabled: true, canExport: false };
const digits = () => String(Math.floor(Math.random() * 1e7)).padStart(7, "0");
const phone = `+99893${digits()}`;
let customer = "";
const period = parsePeriod(undefined, undefined);

const sellers: Record<string, string> = {};
/** A till sale row (the reports read the sales table only). */
async function sale(store: string, total: number, method: string, customerId: string | null) {
  await owner.query(
    `INSERT INTO sales (store_id, channel, customer_id, payment_method, subtotal_uzs, total_uzs, staff_id, idem_key, kpi_percent, kpi_uzs) VALUES ($1, 'till', $2, $3, $4, $4, $5, $6, 0, 0)`,
    [store, customerId, method, total, sellers[store], randomUUID()],
  );
}

beforeAll(async () => {
  await owner.connect();
  await owner.query(`INSERT INTO users (id, name, email, role, updated_at) VALUES ($1, $1, $2, 'tenant', now())`, [user, `${user}@test.local`]);
  for (const s of [A, B]) await owner.query(`INSERT INTO stores (id, slug, name, status, updated_at) VALUES ($1, $2, $3, 'published', now())`, [s, `rp-${s.slice(0, 8)}`, { uz: `Hisobot ${run}` }]);
  for (const s of [A, B]) {
    const role = (await owner.query("INSERT INTO store_roles (store_id, name, can_sell) VALUES ($1, 'Sotuvchi', true) RETURNING id", [s])).rows[0].id;
    sellers[s] = (await owner.query("INSERT INTO store_staff (store_id, role_id, name, pin_hash) VALUES ($1, $2, 'Aziz', 'scrypt$x$y') RETURNING id", [s, role])).rows[0].id;
  }
  customer = (await owner.query("INSERT INTO customers (phone, name, consent_at) VALUES ($1, '=cmd|calc', now()) RETURNING id", [phone])).rows[0].id;
  await sale(A, 100000, "uzcard", customer);
  await sale(A, 50000, "click_qr", customer);
  await sale(A, 70000, "cash", null);
  await sale(B, 999000, "humo", customer);
});

afterAll(async () => {
  for (const s of [A, B]) await dropTestStore(owner, s);
  await owner.query("DELETE FROM customers WHERE id = $1", [customer]);
  await owner.query("DELETE FROM users WHERE id = $1", [user]);
  await owner.end();
});

describe("store customers", () => {
  it("a store sees its own customer with only its own numbers", async () => {
    const list = (await storeCustomers(actorA))!;
    const c = list.find((x) => x.id === customer)!;
    expect(c).toMatchObject({ phone, purchases: 2, totalUzs: 150000, returns: 0 });
  });

  it("another store's id is refused by the database", async () => {
    await expect(withDbContext({ userId: user, storeIds: [A], isMallStaff: false }, (tx) => tx.$queryRaw`SELECT * FROM store_customers(${B}::uuid)`)).rejects.toThrow(/not your store/);
  });

  it("export needs the mall's permission and is audited", async () => {
    expect(await storeCustomersExport(actorA)).toBeNull();
    const rows = (await storeCustomersExport({ ...actorA, canExport: true }))!;
    expect(rows.some((r) => r.id === customer)).toBe(true);
    const log = await owner.query("SELECT after FROM audit_log WHERE store_id = $1 AND action = 'customers.export'", [A]);
    expect(log.rows).toHaveLength(1);
    expect(log.rows[0].after).toMatchObject({ rows: rows.length });
  });

  it("a store without the sales switch gets nothing", async () => {
    expect(await storeCustomers({ ...actorA, enabled: false })).toBeNull();
    expect(await salesJournal({ ...actorA, enabled: false }, period, null)).toBeNull();
  });
});

describe("journal and mall overview", () => {
  it("the journal adds up the store's sales and its export is audited", async () => {
    const j = (await salesJournal(actorA, period, null))!;
    expect(j.totals).toMatchObject({ count: 3, totalUzs: 220000, byMethod: { uzcard: 100000, click_qr: 50000, cash: 70000 } });
    expect((await salesJournal(actorA, period, "online"))!.totals.count).toBe(0);
    expect(await salesJournalExport(actorA, period, null)).toHaveLength(3);
    expect((await owner.query("SELECT 1 FROM audit_log WHERE store_id = $1 AND action = 'sales.export'", [A])).rowCount).toBe(1);
  });

  it("the mall overview shows both stores; only with the analytics right", async () => {
    const o = (await mallOverview(SUPERADMIN_ACCESS, user, period))!;
    expect(o.stores.find((s) => s.storeId === A)).toMatchObject({ count: 3, totalUzs: 220000, tillUzs: 220000, onlineUzs: 0 });
    expect(o.stores.find((s) => s.storeId === B)).toMatchObject({ totalUzs: 999000 });
    const none = { ...SUPERADMIN_ACCESS, superadmin: false, sections: {} } as unknown as Access;
    expect(await mallOverview(none, user, period)).toBeNull();
  });
});
