// Integration tests for the customer's own rights (1.1.0; F43, #94, S16, #37)
// against the local Postgres. Run with: npm run test:db
// What they protect:
//   * a till sale is linked to a customer only by that customer's fresh code,
//     once, and only inside the sale that used it (also when the app has a bug);
//   * a failed sale does not burn the code;
//   * a customer sees purchases of every store, and nobody else's;
//   * the bot answers only the Telegram user who brought the code;
//   * erasing removes the person and keeps the sales; not while an order is open;
//   * the SMS limits follow the superadmin's settings.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("./sms", () => ({ sendSms: async () => "sent" }));

import { SUPERADMIN_ACCESS, type Access } from "@/lib/permissions";
import { pruneCustomerAuth, requestOtp, type SiteCustomer } from "./customer-auth";
import { claimCustomerTelegram, eraseCustomer, listPurchases, newCustomerTelegramCode, newTillCode, purchasesForTelegram, tillCodeHash, unlinkCustomerTelegramUser } from "./customer-rights";
import { prisma, withDbContext } from "./db";
import { storeCustomers } from "./reports";
import { getSmsSettings, saveSmsLimits } from "./settings";
import { dropTestStore } from "./test-cleanup";
import { hashPin, tillSell, type TillActor } from "./till";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 6);
const S = randomUUID();
const user = `cr-${run}`;
const actor: TillActor = { userId: user, storeId: S, enabled: true };
const tg = BigInt(Math.floor(Math.random() * 1e12) + 1);
let staffId = "";
let variant = "";
const people: SiteCustomer[] = [];

async function person(name: string): Promise<SiteCustomer> {
  const phone = `+99894${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`;
  const { rows } = await owner.query("INSERT INTO customers (phone, name, consent_at) VALUES ($1, $2, now()) RETURNING id", [phone, name]);
  const c = { id: rows[0].id, phone, name };
  people.push(c);
  return c;
}
const sell = (customerCode?: string, qty = 1) =>
  tillSell(actor, { staffId, pin: "4071", lines: [{ variantId: variant, qty }], discountPct: 0, method: "cash", customerCode, idemKey: randomUUID() });
const customerOf = async (id?: string) => (await owner.query("SELECT customer_id FROM sales WHERE id = $1", [id])).rows[0].customer_id;

beforeAll(async () => {
  await owner.connect();
  await owner.query("INSERT INTO users (id, name, email, role, updated_at) VALUES ($1, $1, $2, 'tenant', now())", [user, `${user}@test.local`]);
  await owner.query("INSERT INTO stores (id, slug, name, status, updated_at) VALUES ($1, $2, $3, 'published', now())", [S, `cr-${run}`, { uz: "Mijoz testi" }]);
  await owner.query("INSERT INTO store_permissions (store_id, requires_review, can_view_sales, updated_at) VALUES ($1, false, true, now())", [S]);
  const role = (await owner.query("INSERT INTO store_roles (store_id, name, can_sell) VALUES ($1, 'Sotuvchi', true) RETURNING id", [S])).rows[0].id;
  staffId = (await owner.query("INSERT INTO store_staff (store_id, role_id, name, pin_hash) VALUES ($1, $2, 'Aziz', $3) RETURNING id", [S, role, await hashPin("4071")])).rows[0].id;
  const product = (await owner.query("INSERT INTO products (store_id, name, price_uzs, status, updated_at) VALUES ($1, $2, 90000, 'published', now()) RETURNING id", [S, { uz: "Ko'ylak" }])).rows[0].id;
  variant = (await owner.query("SELECT id FROM product_variants WHERE product_id = $1", [product])).rows[0].id;
  await owner.query("INSERT INTO stock_movements (store_id, variant_id, kind, qty) VALUES ($1, $2, 'receipt', 20)", [S, variant]);
});

afterAll(async () => {
  await dropTestStore(owner, S);
  await owner.query("DELETE FROM customer_erasures WHERE customer_id = ANY ($1)", [people.map((p) => p.id)]);
  await owner.query("DELETE FROM customer_otps WHERE phone = ANY ($1)", [people.map((p) => p.phone)]);
  await owner.query("DELETE FROM customers WHERE id = ANY ($1)", [people.map((p) => p.id)]);
  await owner.query("DELETE FROM users WHERE id = $1", [user]);
  await owner.end();
  await prisma.$disconnect();
});

describe("the till code", () => {
  it("links one sale to the customer who showed it, once", async () => {
    const c = await person("Dilnoza");
    const { code } = await newTillCode(c);
    const r = await sell(code);
    expect(r.ok && (await customerOf(r.id))).toBe(c.id);
    expect(await sell(code)).toEqual({ ok: false, errors: { customerCode: "customerCode" } });
    const anonymous = await sell();
    expect(anonymous.ok && (await customerOf(anonymous.id))).toBeNull();
    expect((await storeCustomers({ userId: user, storeId: S, storeName: "", enabled: true, canExport: false }))!.map((x) => x.id)).toEqual([c.id]);
  });

  it("a sale that fails leaves the code usable; a newer or an old code stops the older", async () => {
    const c = await person("Sardor");
    const { code } = await newTillCode(c);
    expect(await sell(code, 5000)).toEqual({ ok: false, errors: { lines: "notEnough" } });
    expect((await sell(code)).ok).toBe(true);
    const old = await newTillCode(c);
    await newTillCode(c);
    expect((await sell(old.code)).ok).toBe(false);
    const late = await newTillCode(c);
    await owner.query("UPDATE customer_till_codes SET expires_at = (now() AT TIME ZONE 'UTC') - interval '1 second' WHERE customer_id = $1", [c.id]);
    expect((await sell(late.code)).ok).toBe(false);
  });

  it("the database refuses a till sale for a customer who showed nothing", async () => {
    const c = await person("Begona");
    const insert = (tx: Parameters<Parameters<typeof withDbContext>[1]>[0]) =>
      tx.sale.create({ data: { storeId: S, channel: "till", customerId: c.id, staffId, paymentMethod: "cash", subtotalUzs: 1000, totalUzs: 1000, idemKey: randomUUID(), kpiPercent: "0", kpiUzs: 0 }, select: { id: true } });
    const ctx = { userId: user, storeIds: [S], isMallStaff: false };
    await expect(withDbContext(ctx, insert)).rejects.toThrow(/consent/);
    // A code used in an earlier transaction does not open the door again.
    const { code } = await newTillCode(c);
    expect((await sell(code)).ok).toBe(true);
    await expect(withDbContext(ctx, insert)).rejects.toThrow(/consent/);
    // And only the store itself may use a code.
    const next = await newTillCode(c);
    await expect(withDbContext({ ...ctx, storeIds: [] }, (tx) => tx.$queryRaw`SELECT customer_till_claim(${S}::uuid, ${tillCodeHash(next.code)})`)).rejects.toThrow(/not your store/);
  });
});

describe("purchase history", () => {
  it("shows the customer's own purchases with a return date, on the site and in the bot", async () => {
    const a = await person("Madina");
    const b = await person("Javlon");
    const { code } = await newTillCode(a);
    await sell(code, 2);
    const mine = await listPurchases(a.id);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ channel: "till", totalUzs: 180000, items: [{ title: "Ko'ylak", qty: 2 }] });
    expect(mine[0].returnUntil).not.toBeNull();
    expect(await listPurchases(b.id)).toEqual([]);

    expect(await purchasesForTelegram(tg)).toBeNull();
    const link = await newCustomerTelegramCode(a);
    expect(await claimCustomerTelegram(link, tg)).toBe(true);
    expect(await claimCustomerTelegram(link, tg + BigInt(1))).toBe(false); // one use
    expect(await purchasesForTelegram(tg)).toHaveLength(1);
    // The same Telegram user links another customer: the first link ends.
    expect(await claimCustomerTelegram(await newCustomerTelegramCode(b), tg)).toBe(true);
    expect(await purchasesForTelegram(tg)).toEqual([]);
    expect(await unlinkCustomerTelegramUser(tg)).toBe(true);
    expect(await purchasesForTelegram(tg)).toBeNull();
  });
});

it("a store the mall hides stays readable for its buyers only (review H1)", async () => {
  const c = await person("Nodira");
  const stranger = await person("Begona");
  const { code } = await newTillCode(c);
  await sell(code);
  await owner.query("UPDATE stores SET status = 'hidden' WHERE id = $1", [S]);
  try {
    expect((await listPurchases(c.id))[0].store).toMatchObject({ name: { uz: "Mijoz testi" }, live: false });
    const see = (customerId: string) => withDbContext({ userId: null, storeIds: [], isMallStaff: false, customerId }, (tx) => tx.store.count({ where: { id: S } }));
    expect(await see(c.id)).toBe(1);
    expect(await see(stranger.id)).toBe(0);
  } finally {
    await owner.query("UPDATE stores SET status = 'published' WHERE id = $1", [S]);
  }
});

it("an old code of somebody else does not block the same digits (review L7)", async () => {
  const [a, b] = [await person("a"), await person("b")];
  const make = (id: string) => withDbContext({ userId: null, storeIds: [], isMallStaff: false, customerId: id }, (tx) => tx.$queryRaw`SELECT customer_till_code_new(${tillCodeHash("99999999")})`);
  await make(a.id);
  await expect(make(b.id)).rejects.toThrow(/code_hash/); // still live: the app draws other digits
  await owner.query("UPDATE customer_till_codes SET expires_at = '2020-01-01' WHERE customer_id = $1", [a.id]);
  await make(b.id);
});

describe("erasing a customer", () => {
  it("removes the person, keeps the sale, and the number can sign up again", async () => {
    const c = await person("O'chuvchi");
    const { code } = await newTillCode(c);
    const r = await sell(code);
    const saleId = r.ok ? r.id : "";
    const orderId = randomUUID();
    const order = (status: string) =>
      owner.query(
        `INSERT INTO orders (id, number, store_id, customer_id, status, pay_mode, contact_name, contact_phone, note, subtotal_uzs, total_uzs, reserved_until)
         VALUES ($1, $2, $3, $4, $5, 'on_pickup', 'Ism', $6, 'eshik kodi 12', 1000, 1000, now() + interval '1 day')`,
        [orderId, `${run.toUpperCase().replace(/[^0-9A-Z]/g, "0").slice(0, 4)}-ER01`, S, c.id, status, c.phone],
      );
    await order("new");
    expect(await eraseCustomer(c, "0000x")).toEqual({ ok: false, error: "phone4" });
    expect(await eraseCustomer(c, c.phone.slice(-4))).toEqual({ ok: false, error: "openOrder" });
    await owner.query("UPDATE orders SET status = 'cancelled', cancelled_at = now() WHERE id = $1", [orderId]);
    await owner.query("INSERT INTO customer_sessions (customer_id, token_hash, expires_at) VALUES ($1, $2, now() + interval '1 day')", [c.id, `t-${run}`]);
    expect(await eraseCustomer(c, c.phone.slice(-4))).toEqual({ ok: true });

    const row = (await owner.query("SELECT phone, name, disabled_at FROM customers WHERE id = $1", [c.id])).rows[0];
    expect(row).toMatchObject({ phone: `erased:${c.id}`, name: null });
    const o = (await owner.query("SELECT contact_name, contact_phone, note FROM orders WHERE id = $1", [orderId])).rows[0];
    expect(o).toEqual({ contact_name: "—", contact_phone: "+998000000000", note: null });
    expect((await owner.query("SELECT 1 FROM customer_sessions WHERE customer_id = $1", [c.id])).rowCount).toBe(0);
    expect(await customerOf(saleId)).toBe(c.id); // the sale stays, pointing at nobody
    expect((await storeCustomers({ userId: user, storeId: S, storeName: "", enabled: true, canExport: false }))!.some((x) => x.id === c.id)).toBe(false);
    const log = await owner.query("SELECT row_to_json(a)::text AS t FROM audit_log a WHERE entity_id = $1 AND action = 'customer.erase'", [c.id]);
    expect(log.rowCount).toBe(1);
    expect(log.rows[0].t).not.toContain(c.phone);
    // A checkout that was open in another tab comes too late (review L4).
    await expect(
      withDbContext({ userId: null, storeIds: [S], isMallStaff: false, customerId: c.id }, (tx) =>
        tx.order.create({ data: { number: `${run.toUpperCase().slice(0, 4)}-ER02`, storeId: S, customerId: c.id, status: "new", payMode: "on_pickup", contactName: "Ism", contactPhone: c.phone, subtotalUzs: 1000, totalUzs: 1000, reservedUntil: new Date() } }),
      ),
    ).rejects.toThrow(/account is closed/);
    const again = await owner.query("INSERT INTO customers (phone, consent_at) VALUES ($1, now()) RETURNING id", [c.phone]);
    people.push({ id: again.rows[0].id, phone: c.phone, name: null });
  });

  it("the app role cannot mark a customer as erasing or call it for somebody else", async () => {
    const c = await person("Boshqa");
    await expect(withDbContext({ userId: null, storeIds: [], isMallStaff: false, customerId: c.id }, (tx) => tx.$executeRaw`INSERT INTO customer_erasures (customer_id, tx) VALUES (${c.id}::uuid, '1')`)).rejects.toThrow(/permission denied/);
    await expect(withDbContext({ userId: user, storeIds: [S], isMallStaff: false }, (tx) => tx.$queryRaw`SELECT customer_erase()::text[]`)).rejects.toThrow(/no customer/);
  });
});

it("one number gets at most 10 codes a day; old codes and sessions are pruned (review M2, L5)", async () => {
  const c = await person("Kunlik");
  for (let i = 1; i <= 10; i++) await owner.query("INSERT INTO customer_otps (phone, code_hash, expires_at, created_at) VALUES ($1, 'x', now(), (now() AT TIME ZONE 'UTC') - make_interval(hours => $2))", [c.phone, i]);
  expect(await requestOtp(c.phone, "cr-day", "uz")).toEqual({ ok: false, error: "tooMany" });
  await owner.query("UPDATE customer_otps SET created_at = created_at - interval '3 days' WHERE phone = $1", [c.phone]);
  await owner.query("INSERT INTO customer_sessions (customer_id, token_hash, expires_at) VALUES ($1, $2, '2020-01-01')", [c.id, `old-${run}`]);
  await pruneCustomerAuth();
  expect((await owner.query("SELECT (SELECT count(*) FROM customer_otps WHERE phone = $1)::int AS o, (SELECT count(*) FROM customer_sessions WHERE customer_id = $2)::int AS s", [c.phone, c.id])).rows[0]).toEqual({ o: 0, s: 0 });
});

describe("SMS limits", () => {
  it("only the superadmin changes them, within bounds, audited; sign-in follows them", async () => {
    const boss = { userId: user, access: SUPERADMIN_ACCESS };
    const before = (await getSmsSettings(boss))!.limits;
    const nobody = { userId: user, access: { ...SUPERADMIN_ACCESS, superadmin: false } as unknown as Access };
    expect(await getSmsSettings(nobody)).toBeNull();
    expect((await saveSmsLimits(nobody, {})).ok).toBe(false);
    expect(await saveSmsLimits(boss, { otpPerPhone: "0", otpPerIp: "0", otpSite: "-1" })).toEqual({ ok: false, errors: { otpPerPhone: "invalid", otpSite: "invalid" } });
    try {
      const ip = `cr-${run}`;
      expect((await saveSmsLimits(boss, { otpPerPhone: "3", otpPerIp: "1", otpSite: "0" })).ok).toBe(true);
      expect((await requestOtp((await person("a")).phone, ip, "uz")).ok).toBe(true);
      expect(await requestOtp((await person("b")).phone, ip, "uz")).toEqual({ ok: false, error: "tooMany" });
      expect((await saveSmsLimits(boss, { otpPerPhone: "3", otpPerIp: "0", otpSite: "0" })).ok).toBe(true);
      expect((await requestOtp((await person("c")).phone, ip, "uz")).ok).toBe(true);
    } finally {
      await saveSmsLimits(boss, Object.fromEntries(Object.entries(before).map(([k, v]) => [k, String(v)])));
    }
  });
});
