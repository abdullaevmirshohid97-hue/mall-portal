// Integration tests for 1.2.0 (F42 category KPI, F20 content age, F36 floor)
// against the local Postgres. Run with: npm run test:db
// What they protect:
//   * a seller's category percent decides the KPI of those lines, and a return
//     takes back exactly that percent;
//   * the database refuses a KPI that does not follow from the lines;
//   * another store cannot read or write a person's percents;
//   * the 30-day reminder counts from the newest change and a confirmation resets it;
//   * a live promotion knows its store's floor only when the store is on the published map.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, expect, it } from "vitest";
import { currentMonth } from "@/lib/till";
import { prisma, withDbContext } from "./db";
import { confirmContent, myContentAge } from "./freshness";
import { getLivePromotion } from "./promotions";
import { dropTestStore } from "./test-cleanup";
import { hashPin, payrollReport, staffPage, tillReceipt, tillReturn, tillSell, updateStaff, type TillActor } from "./till";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 6);
const S = randomUUID();
const user = `so-${run}`;
const actor: TillActor = { userId: user, storeId: S, enabled: true };
let staffId = "";
let roleId = "";
const cat: string[] = [];
const variants: string[] = [];
const staffForm = () => ({ name: "Aziz", phone: "", roleId, payType: "kpi", baseSalaryUzs: "0", kpiPercent: "2", planUzs: "", bonusUzs: "0" });

beforeAll(async () => {
  await owner.connect();
  await owner.query("INSERT INTO users (id, name, email, role, updated_at) VALUES ($1, $1, $2, 'tenant', now())", [user, `${user}@test.local`]);
  await owner.query("INSERT INTO stores (id, slug, name, status, updated_at) VALUES ($1, $2, $3, 'published', now())", [S, `so-${run}`, { uz: "Ops testi" }]);
  await owner.query("INSERT INTO store_permissions (store_id, requires_review, can_view_sales, updated_at) VALUES ($1, false, true, now())", [S]);
  for (const n of ["a", "b"]) cat.push((await owner.query("INSERT INTO categories (slug, name) VALUES ($1, $2) RETURNING id", [`so-${run}-${n}`, { uz: n }])).rows[0].id);
  roleId = (await owner.query("INSERT INTO store_roles (store_id, name, can_sell, can_return, can_discount, discount_limit_pct) VALUES ($1, 'Kassir', true, true, true, 50) RETURNING id", [S])).rows[0].id;
  staffId = (await owner.query("INSERT INTO store_staff (store_id, role_id, name, pin_hash, pay_type, kpi_percent) VALUES ($1, $2, 'Aziz', $3, 'kpi', 2) RETURNING id", [S, roleId, await hashPin("4071")])).rows[0].id;
  for (const c of cat) {
    const p = (await owner.query("INSERT INTO products (store_id, category_id, name, price_uzs, status, updated_at) VALUES ($1, $2, $3, 100000, 'published', now()) RETURNING id", [S, c, { uz: "Tovar" }])).rows[0].id;
    variants.push((await owner.query("SELECT id FROM product_variants WHERE product_id = $1", [p])).rows[0].id);
  }
});

afterAll(async () => {
  await owner.query("DELETE FROM promotions WHERE store_id = $1", [S]);
  await dropTestStore(owner, S);
  await owner.query("DELETE FROM categories WHERE id = ANY ($1)", [cat]);
  await owner.query("DELETE FROM users WHERE id = $1", [user]);
  await owner.end();
  await prisma.$disconnect();
});

const sell = (lines: [number, number][], discountPct = 0) =>
  tillSell(actor, { staffId, pin: "4071", lines: lines.map(([v, qty]) => ({ variantId: variants[v], qty })), discountPct, method: "cash", idemKey: randomUUID() });
const me = async () => (await payrollReport(actor, currentMonth()))!.find((r) => r.id === staffId)!;

it("a category percent pays its own lines and a return takes back the same", async () => {
  expect((await updateStaff(actor, staffId, staffForm(), { [cat[0]]: "10", [cat[1]]: "" })).ok).toBe(true);
  expect((await staffPage(actor)).staff[0].categoryKpi).toEqual({ [cat[0]]: "10" });
  // 100 000 at 10% + 200 000 at the person's own 2%, after a 10% discount: 9 000 + 3 600.
  const r = await sell([[0, 1], [1, 2]], 10);
  expect(r).toMatchObject({ ok: true, totalUzs: 270000 });
  expect((await me()).pay.kpiUzs).toBe(12600);
  const seq = r.ok ? r.seq! : "";
  const receipt = (await tillReceipt(actor, seq))!;
  const first = (await owner.query("SELECT id FROM sale_items WHERE sale_id = $1 AND variant_id = $2", [receipt.id, variants[0]])).rows[0].id;
  expect((await tillReturn(actor, { seq, staffId, pin: "4071", reason: "disliked", note: "", restock: false, qty: { [first]: 1 } })).ok).toBe(true);
  expect((await me()).pay.kpiUzs).toBe(3600);
  // A later change of the percent does not touch what is already sold.
  expect((await updateStaff(actor, staffId, staffForm(), {})).ok).toBe(true);
  expect((await me()).pay.kpiUzs).toBe(3600);
});

it("a very large sale fits (no integer overflow in the checks)", async () => {
  expect(await sell([[1, 9000]])).toMatchObject({ ok: true, totalUzs: 900_000_000 });
});

it("refuses bad percents and unknown categories without changing the person", async () => {
  expect(await updateStaff(actor, staffId, staffForm(), { [cat[0]]: "60" })).toEqual({ ok: false, errors: { categoryKpi: "invalid" } });
  await expect(updateStaff(actor, staffId, { ...staffForm(), name: "Boshqa" }, { [randomUUID()]: "5" })).rejects.toThrow(/unknown category/);
  expect((await staffPage(actor)).staff[0].name).toBe("Aziz");
});

it("the database checks the KPI against the lines and hides percents from other stores", async () => {
  const wrong = (kpiUzs: number) =>
    withDbContext({ userId: user, storeIds: [S], isMallStaff: false }, (tx) =>
      tx.sale.create({ data: { storeId: S, channel: "till", staffId, paymentMethod: "cash", subtotalUzs: 100000, totalUzs: 100000, idemKey: randomUUID(), kpiPercent: "2", kpiUzs }, select: { id: true } }),
    );
  await expect(wrong(50000)).rejects.toThrow(/KPI/);
  await expect(wrong(1999)).rejects.toThrow(/KPI/);
  await updateStaff(actor, staffId, staffForm(), { [cat[0]]: "10" });
  const other = { userId: user, storeIds: [randomUUID()], isMallStaff: false };
  expect(await withDbContext(other, (tx) => tx.storeStaffKpi.count({ where: { staffId } }))).toBe(0);
  await expect(withDbContext(other, (tx) => tx.storeStaffKpi.create({ data: { staffId, categoryId: cat[1], storeId: other.storeIds[0], percent: "50" } }))).rejects.toThrow();
});

it("counts the days since the newest change; a confirmation starts again", async () => {
  await owner.query("UPDATE stores SET updated_at = now() - interval '90 days' WHERE id = $1", [S]);
  await owner.query("UPDATE products SET updated_at = now() - interval '45 days' WHERE store_id = $1", [S]);
  expect(await myContentAge(actor)).toBe(45);
  await confirmContent(actor);
  expect(await myContentAge(actor)).toBe(0);
  expect((await owner.query("SELECT 1 FROM audit_log WHERE store_id = $1 AND action = 'content.confirm'", [S])).rowCount).toBe(1);
});

it("a promotion shows its store's floor only from the published map", async () => {
  const promo = (await owner.query("INSERT INTO promotions (store_id, title, starts_at, ends_at, status, updated_at) VALUES ($1, $2, now() - interval '1 day', now() + interval '1 day', 'published', now()) RETURNING id", [S, { uz: "Aksiya" }])).rows[0].id;
  expect((await getLivePromotion(promo))!.store).toMatchObject({ floor: null });
  const map = (await owner.query("SELECT f.id AS floor, f.level, f.map_version_id AS version FROM floors f JOIN map_versions v ON v.id = f.map_version_id WHERE v.status = 'published' LIMIT 1")).rows[0];
  if (!map) return; // no published map in this database
  const zone = (await owner.query("INSERT INTO zones (map_version_id, key, floor_id, type, polygon, store_id) VALUES ($1, $2, $3, 'store', '[]', $4) RETURNING id", [map.version, `so-${run}`, map.floor, S])).rows[0].id;
  try {
    expect((await getLivePromotion(promo))!.store).toMatchObject({ floor: map.level });
  } finally {
    await owner.query("DELETE FROM zones WHERE id = $1", [zone]);
  }
});
