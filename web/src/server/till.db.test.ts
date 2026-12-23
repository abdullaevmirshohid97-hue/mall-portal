// Integration tests for the till, staff and KPI (Stage 13; F41, F42, F44) against the local Postgres.
// Run with: npm run test:db
// What they protect:
//   * a double click on "To'landi" (same key) makes ONE sale and takes stock once;
//   * two tills selling the last piece at once: one sells, the other gets "not enough";
//   * a wrong PIN is counted, and 5 wrong tries lock the person for 15 minutes;
//   * a seller cannot give more discount than the role allows, a stockkeeper cannot sell;
//   * KPI is fixed per sale (the database checks the sum) and returns take it back;
//   * a till return cannot give back more than was sold (service and database);
//   * the till search never carries cost.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { currentMonth } from "@/lib/till";
import { withDbContext } from "./db";
import { dropTestStore } from "./test-cleanup";
import { moveStock } from "./stock";
import { addStaff, checkPin, payrollReport, resetPin, staffPage, tillReceipt, tillReturn, tillSearch, tillSell, type TillActor } from "./till";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 6);
const A = randomUUID();
const user = `ts-${run}`;
const a: TillActor = { userId: user, storeId: A, enabled: true };
const asStore = { userId: null, storeIds: [A], isMallStaff: false };
const barcode = `478${String(Math.floor(Math.random() * 1e10)).padStart(10, "0")}`;
let variant = "";
let roles: Record<string, string> = {};
let seller = "";
let cashier = "";
let keeper = "";

const stock = async () => Number((await owner.query("SELECT on_hand FROM stock_levels WHERE variant_id = $1", [variant])).rows[0].on_hand);
const staffInput = (name: string, roleId: string, kpiPercent: string) => ({ name, roleId, payType: "both", baseSalaryUzs: "1000000", kpiPercent, planUzs: "150000", bonusUzs: "50000" });
const sell = (staffId: string, pin: string, qty: number, extra: object = {}) =>
  tillSell(a, { staffId, pin, lines: [{ variantId: variant, qty }], discountPct: 0, method: "cash", idemKey: randomUUID(), ...extra });

beforeAll(async () => {
  await owner.connect();
  await owner.query(`INSERT INTO users (id, name, email, role, updated_at) VALUES ($1, $1, $2, 'tenant', now())`, [user, `${user}@test.local`]);
  await owner.query(`INSERT INTO stores (id, slug, name, status, updated_at) VALUES ($1, $2, $3, 'published', now())`, [A, `till-${run}`, { uz: `Kassa ${run}` }]);
  await owner.query(`INSERT INTO store_permissions (store_id, requires_review, can_view_sales, updated_at) VALUES ($1, false, true, now())`, [A]);
  const p = await owner.query(
    `INSERT INTO products (store_id, name, price_uzs, status, track_stock, updated_at) VALUES ($1, $2, 100000, 'published', true, now()) RETURNING id`,
    [A, { uz: `Shim ${run}` }],
  );
  variant = (await owner.query("SELECT id FROM product_variants WHERE product_id = $1", [p.rows[0].id])).rows[0].id;
  await owner.query("UPDATE product_variants SET barcode = $1 WHERE id = $2", [barcode, variant]);
  await withDbContext(asStore, (tx) => moveStock(tx, { storeId: A, variantId: variant, kind: "receipt", qty: 10 }));
  const page = await staffPage(a);
  roles = Object.fromEntries(page.roles.map((r) => [r.key!, r.id]));
});

afterAll(async () => {
  await dropTestStore(owner, A);
  await owner.query("DELETE FROM users WHERE id = $1", [user]);
  await owner.end();
});

describe("staff", () => {
  it("starts with four roles and refuses an easy PIN", async () => {
    expect(Object.keys(roles).sort()).toEqual(["cashier", "manager", "seller", "stockkeeper"]);
    expect(await addStaff(a, staffInput("Aziz", roles.seller!, "2"), "1234")).toMatchObject({ ok: false, errors: { pin: "weakPin" } });
    const s = await addStaff(a, staffInput("Aziz", roles.seller!, "2.5"), "4071");
    const c = await addStaff(a, staffInput("Nodira", roles.cashier!, "1"), "5826");
    const k = await addStaff(a, staffInput("Botir", roles.stockkeeper!, "0"), "9013");
    expect(s.ok && c.ok && k.ok).toBe(true);
    seller = s.ok ? s.id! : "";
    cashier = c.ok ? c.id! : "";
    keeper = k.ok ? k.id! : "";
    const hash = (await owner.query("SELECT pin_hash FROM store_staff WHERE id = $1", [seller])).rows[0].pin_hash as string;
    expect(hash.startsWith("scrypt$")).toBe(true);
    expect(hash).not.toContain("4071");
  });

  it("locks a person after 5 wrong PINs, even with the right one after", async () => {
    for (let i = 0; i < 4; i++) expect(await checkPin(a, keeper, "0000")).toMatchObject({ ok: false, errors: { pin: "badPin" } });
    expect(await checkPin(a, keeper, "0000")).toMatchObject({ ok: false, errors: { pin: "locked" } });
    expect(await checkPin(a, keeper, "9013")).toMatchObject({ ok: false, errors: { pin: "locked" } });
    expect((await resetPin(a, keeper, "9014")).ok).toBe(true);
    expect((await checkPin(a, keeper, "9014")).ok).toBe(true);
  });

  it("each next 5 wrong PINs lock twice as long, so a PIN cannot be walked through", async () => {
    for (let i = 0; i < 5; i++) await checkPin(a, keeper, "0000");
    // The first lock (15 min) runs out; the count is kept.
    await owner.query("UPDATE store_staff SET locked_until = now() - interval '1 second' WHERE id = $1", [keeper]);
    for (let i = 0; i < 4; i++) expect(await checkPin(a, keeper, "0000")).toMatchObject({ ok: false, errors: { pin: "badPin" } });
    expect(await checkPin(a, keeper, "0000")).toMatchObject({ ok: false, errors: { pin: "locked" } });
    const { rows } = await owner.query("SELECT pin_failed, extract(epoch FROM locked_until - now()) / 60 AS minutes FROM store_staff WHERE id = $1", [keeper]);
    expect(rows[0].pin_failed).toBe(10);
    expect(Number(rows[0].minutes)).toBeGreaterThan(25);
    expect((await resetPin(a, keeper, "9014")).ok).toBe(true);
    expect((await owner.query("SELECT pin_failed FROM store_staff WHERE id = $1", [keeper])).rows[0].pin_failed).toBe(0);
  });
});

describe("the till", () => {
  it("finds by barcode and never carries cost", async () => {
    const found = await tillSearch(a, barcode);
    expect(found).toHaveLength(1);
    expect(Object.keys(found[0]!).some((k) => /cost/i.test(k))).toBe(false);
  });

  it("a double click with the same key is one sale, stock taken once, KPI fixed", async () => {
    const before = await stock();
    const input = { staffId: seller, pin: "4071", lines: [{ variantId: variant, qty: 1 }], discountPct: 5, method: "uzcard", idemKey: randomUUID() };
    const [x, y] = await Promise.all([tillSell(a, input), tillSell(a, input)]);
    expect(x.ok && y.ok).toBe(true);
    expect(x.ok && y.ok && x.seq === y.seq).toBe(true);
    expect(await stock()).toBe(before - 1);
    const row = (await owner.query("SELECT total_uzs, discount_uzs, kpi_uzs, staff_id FROM sales WHERE id = $1", [x.ok ? x.id : ""])).rows[0];
    expect(row).toMatchObject({ total_uzs: 95000, discount_uzs: 5000, kpi_uzs: 2375, staff_id: seller });
  });

  it("refuses more discount than the role allows and a person who may not sell", async () => {
    expect(await sell(seller, "4071", 1, { discountPct: 10 })).toMatchObject({ ok: false, errors: { discountPct: "overLimit" } });
    expect(await sell(keeper, "9014", 1)).toMatchObject({ ok: false, errors: { staffId: "cannotSell" } });
    expect(await sell(seller, "4072", 1)).toMatchObject({ ok: false, errors: { pin: "badPin" } });
  });

  it("the database refuses a KPI that does not match the sale", async () => {
    await expect(
      owner.query(`INSERT INTO sales (store_id, channel, payment_method, subtotal_uzs, total_uzs, staff_id, idem_key, kpi_percent, kpi_uzs) VALUES ($1, 'till', 'cash', 1000, 1000, $2, $3, 10, 999)`, [A, seller, randomUUID()]),
    ).rejects.toThrow(/sales_kpi/);
  });

  it("two tills selling the last pieces at once: one wins, one hears 'not enough'", async () => {
    const left = await stock();
    await withDbContext(asStore, (tx) => moveStock(tx, { storeId: A, variantId: variant, kind: "adjust", qty: 1 - left, reason: "test" }));
    const r = await Promise.all([sell(seller, "4071", 1), sell(cashier, "5826", 1)]);
    expect(r.filter((x) => x.ok)).toHaveLength(1);
    expect(r.find((x) => !x.ok)).toMatchObject({ errors: { lines: "notEnough" } });
    expect(await stock()).toBe(0);
    await withDbContext(asStore, (tx) => moveStock(tx, { storeId: A, variantId: variant, kind: "receipt", qty: 10 }));
  });
});

describe("returns at the till and pay", () => {
  let seq = "";
  let line = "";

  it("returns part of a card sale through the terminal, back on the shelf", async () => {
    const s = await sell(seller, "4071", 3, { method: "visa" });
    expect(s.ok).toBe(true);
    seq = s.ok ? s.seq! : "";
    const r = await tillReceipt(a, seq);
    line = r!.items[0]!.id;
    const before = await stock();
    expect(await tillReturn(a, { seq, staffId: seller, pin: "4071", reason: "size", note: "", restock: true, qty: { [line]: 1 } })).toMatchObject({ ok: false, errors: { staffId: "cannotReturn" } });
    const back = await tillReturn(a, { seq, staffId: cashier, pin: "5826", reason: "size", note: "", restock: true, qty: { [line]: 1 } });
    expect(back).toMatchObject({ ok: true, refundUzs: 100000, method: "terminal" });
    expect(await stock()).toBe(before + 1);
    expect((await tillReceipt(a, seq))!.items[0]!.returnable).toBe(2);
  });

  it("cannot return more than was sold (service, then database)", async () => {
    expect(await tillReturn(a, { seq, staffId: cashier, pin: "5826", reason: "size", note: "", restock: false, qty: { [line]: 3 } })).toMatchObject({ ok: false, errors: { lines: "tooManyPieces" } });
    const saleId = (await owner.query("SELECT id FROM sales WHERE seq = $1", [seq])).rows[0].id;
    await expect(
      withDbContext(asStore, async (tx) => {
        const ret = await tx.return.create({ data: { storeId: A, saleId, staffId: cashier, reason: "other", description: "too much money back", refundUzs: 400000 }, select: { id: true } });
        await tx.returnItem.create({ data: { returnId: ret.id, storeId: A, saleItemId: line, qty: 2, amountUzs: 400000 } });
      }),
    ).rejects.toThrow();
  });

  it("the month's pay: sales minus returns, KPI back for returns, bonus when the plan is met", async () => {
    const rows = (await payrollReport(a, currentMonth()))!;
    const aziz = rows.find((r) => r.name === "Aziz")!;
    // 95 000 (discounted) + 100 000 (last piece race, if Aziz won) + 300 000, minus a 100 000 return.
    const salesSum = Number((await owner.query("SELECT coalesce(sum(total_uzs),0) AS s, coalesce(sum(kpi_uzs),0) AS k FROM sales WHERE staff_id = $1", [seller])).rows[0].s);
    const kpiSum = Number((await owner.query("SELECT coalesce(sum(kpi_uzs),0) AS k FROM sales WHERE staff_id = $1", [seller])).rows[0].k);
    expect(aziz.salesUzs).toBe(salesSum);
    expect(aziz.returnsUzs).toBe(100000);
    expect(aziz.netUzs).toBe(salesSum - 100000);
    expect(aziz.pay.kpiUzs).toBe(kpiSum - 2500);
    expect(aziz.pay.baseUzs).toBe(1000000);
    expect(aziz.pay.planMet).toBe(true);
    expect(aziz.pay.totalUzs).toBe(1000000 + kpiSum - 2500 + 50000);
    const botir = rows.find((r) => r.name === "Botir")!;
    expect(botir.pay).toMatchObject({ kpiUzs: 0, planMet: false, bonusUzs: 0, totalUzs: 1000000 });
  });
});
