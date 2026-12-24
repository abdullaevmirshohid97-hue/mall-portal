// Integration tests for customers, orders and the sales ledger (Stage 10) against
// the local Postgres. Run with: npm run test:db
// What they protect:
//   * SMS sign-in: resend wait, wrong code, single use, 5 tries per code;
//   * prices come from the database, never from the cart; one store per order;
//   * an order holds its stock; the last item cannot be promised twice;
//   * a customer sees only their own orders (RLS);
//   * hand-over needs the customer's code and writes one sale (append-only);
//   * unpaid or uncollected orders expire and free their stock;
//   * a payment for a closed order is refused; a refund cancels the order.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const sms: { to: string; text: string }[] = [];
vi.mock("./sms", () => ({
  sendSms: async (to: string, text: string) => {
    sms.push({ to, text });
    return "sent";
  },
}));

import { pickupCode } from "@/lib/orders";
import { customerSecret, requestOtp, verifyOtp, type SiteCustomer } from "./customer-auth";
import { prisma, withDbContext } from "./db";
import { OrderClosedError, orderPaid, orderRefunded } from "./order-hooks";
import { cancelByCustomer, expireOrders, getCustomerOrder, handOver, listCustomerOrders, markReady, placeOrder, quoteCart, type OrderActor } from "./orders";
import { moveStock } from "./stock";

process.env.BETTER_AUTH_SECRET ||= "test-secret-for-orders-db-test-0123456789";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 6);
const A = randomUUID();
const B = randomUUID();
const staff = `os-${run}`;
const actor: OrderActor = { userId: staff, storeId: A, enabled: true };
const digits = () => String(Math.floor(Math.random() * 1e7)).padStart(7, "0");
const phone1 = `+99890${digits()}`;
const phone2 = `+99891${digits()}`;
let c1: SiteCustomer;
let c2: SiteCustomer;
let variant = "";
let variantB = "";

const level = async (v: string) => (await owner.query("SELECT on_hand, reserved FROM stock_levels WHERE variant_id = $1", [v])).rows[0];
const codeFrom = (to: string) => /(\d{6})/.exec([...sms].reverse().find((m) => m.to === to)!.text)![1]!;
const asStore = (storeId: string) => ({ userId: staff, storeIds: [storeId], isMallStaff: false });
const order = (c: SiteCustomer, qty: number, extra: Record<string, string> = {}) =>
  placeOrder(c, [{ variantId: variant, qty }], { name: "Ali", phone: c.phone, fulfilment: "pickup", payMode: "on_pickup", ...extra });

async function newProduct(storeId: string, price: number): Promise<string> {
  const { rows } = await owner.query(`INSERT INTO products (store_id, name, price_uzs, status, updated_at) VALUES ($1, $2, $3, 'published', now()) RETURNING id`, [storeId, { uz: `Kurtka ${run}` }, price]);
  const v = await owner.query("SELECT id FROM product_variants WHERE product_id = $1", [rows[0].id]);
  return v.rows[0].id;
}

async function signIn(phone: string): Promise<SiteCustomer> {
  expect(await requestOtp(phone, `10.9.${run.length}.1`, "uz")).toEqual({ ok: true, phone });
  const r = await verifyOtp(phone, codeFrom(phone), "10.9.0.1", "vitest");
  expect(r.ok).toBe(true);
  return { id: r.ok ? r.customerId : "", phone, name: null };
}

beforeAll(async () => {
  await owner.connect();
  await owner.query(`INSERT INTO stores (id, slug, name, status, updated_at) VALUES ($1, $2, $3, 'published', now()), ($4, $5, $3, 'published', now())`, [A, `ord-a-${run}`, { uz: `Do'kon ${run}` }, B, `ord-b-${run}`]);
  await owner.query(`INSERT INTO store_permissions (store_id, requires_review, updated_at) VALUES ($1, false, now()), ($2, false, now())`, [A, B]);
  await owner.query(`INSERT INTO users (id, name, email, role, updated_at) VALUES ($1, $1, $2, 'tenant', now())`, [staff, `${staff}@test.local`]);
  variant = await newProduct(A, 50000);
  variantB = await newProduct(B, 20000);
  await withDbContext(asStore(A), (tx) => moveStock(tx, { storeId: A, variantId: variant, kind: "receipt", qty: 3, actorId: staff }));
});

afterAll(async () => {
  for (const sql of [
    "DELETE FROM sale_items WHERE store_id = ANY($1::uuid[])",
    "DELETE FROM sales WHERE store_id = ANY($1::uuid[])",
    "DELETE FROM order_items WHERE store_id = ANY($1::uuid[])",
    "DELETE FROM orders WHERE store_id = ANY($1::uuid[])",
    "DELETE FROM stock_movements WHERE store_id = ANY($1::uuid[])",
    "DELETE FROM audit_log WHERE store_id = ANY($1::uuid[])",
    "DELETE FROM stores WHERE id = ANY($1::uuid[])",
  ])
    await owner.query(sql, [[A, B]]).catch((e) => console.warn(sql, e.message));
  await owner.query("DELETE FROM customer_sessions WHERE customer_id IN (SELECT id FROM customers WHERE phone = ANY($1))", [[phone1, phone2]]);
  await owner.query("DELETE FROM customer_otps WHERE phone = ANY($1)", [[phone1, phone2]]);
  await owner.query("DELETE FROM customers WHERE phone = ANY($1)", [[phone1, phone2]]);
  await owner.query("DELETE FROM users WHERE id = $1", [staff]);
  await owner.end();
  await prisma.$disconnect();
});

describe("SMS sign-in", () => {
  it("waits before a resend, refuses a wrong code, and a code works once", async () => {
    expect(await requestOtp(phone1, "10.9.0.2", "uz")).toEqual({ ok: true, phone: phone1 });
    expect(await requestOtp(phone1, "10.9.0.2", "uz")).toEqual({ ok: false, error: "tooSoon" });
    const code = codeFrom(phone1);
    const wrong = code === "000000" ? "111111" : "000000";
    expect(await verifyOtp(phone1, wrong, "ip", "ua")).toEqual({ ok: false, error: "badCode" });
    const ok = await verifyOtp(phone1, code, "ip", "ua");
    expect(ok).toMatchObject({ ok: true });
    expect(ok.token).toMatch(/^[\w-]{40,}$/);
    expect(await verifyOtp(phone1, code, "ip", "ua")).toEqual({ ok: false, error: "expired" });
    c1 = { id: ok.ok ? ok.customerId : "", phone: phone1, name: null };
    // Only hashes are stored.
    const { rows } = await owner.query("SELECT code_hash FROM customer_otps WHERE phone = $1", [phone1]);
    expect(rows.every((r) => !String(r.code_hash).includes(code))).toBe(true);
  });

  it("parallel requests for one phone from many addresses send one code (S18 review)", async () => {
    const victim = `+99894${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`;
    const r = await Promise.all(Array.from({ length: 6 }, (_, i) => requestOtp(victim, `10.77.${i}.1`, "uz")));
    expect(r.filter((x) => x.ok)).toHaveLength(1);
    expect((await owner.query("SELECT count(*)::int AS n FROM customer_otps WHERE phone = $1", [victim])).rows[0].n).toBe(1);
    await owner.query("DELETE FROM customer_otps WHERE phone = $1", [victim]);
  });

  it("closes a code after 5 wrong tries", async () => {
    expect((await requestOtp(phone2, "10.9.0.3", "ru")).ok).toBe(true);
    const code = codeFrom(phone2);
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) expect(await verifyOtp(phone2, wrong, "ip", "ua")).toEqual({ ok: false, error: "badCode" });
    expect(await verifyOtp(phone2, code, "ip", "ua")).toEqual({ ok: false, error: "tooMany" });
    // A new code after the wait; the test moves the old one back in time.
    await owner.query("UPDATE customer_otps SET created_at = created_at - interval '2 minutes' WHERE phone = $1", [phone2]);
    c2 = await signIn(phone2);
  });
});

describe("cart and checkout", () => {
  it("prices come from the database and one order is one store", async () => {
    const q = await quoteCart([{ variantId: variant, qty: 2, priceUzs: 1 }]);
    expect(q.ok && q.quote.totalUzs).toBe(100000);
    expect(await quoteCart([{ variantId: variant, qty: 1 }, { variantId: variantB, qty: 1 }])).toEqual({ ok: false, error: "oneStore" });
    expect(await quoteCart([{ variantId: randomUUID(), qty: 1 }])).toEqual({ ok: false, error: "unavailable" });
  });

  it("an order holds its stock and the last items cannot be promised twice", async () => {
    const r = await order(c1, 2);
    expect(r.ok).toBe(true);
    expect(await level(variant)).toEqual({ on_hand: 3, reserved: 2 });
    expect(await order(c2, 2)).toEqual({ ok: false, errors: { _form: "outOfStock" } });
    // Delivery is offered only with online payment (#91); this store has none.
    expect((await order(c2, 1, { fulfilment: "delivery", address: "Chilonzor 1-uy" })).ok).toBe(false);
  });

  it("a customer sees only their own orders", async () => {
    const mine = await listCustomerOrders(c1);
    expect(mine).toHaveLength(1);
    expect(await getCustomerOrder(c2, mine[0]!.number)).toBeNull();
    expect(await listCustomerOrders(c2)).toHaveLength(0);
    const seen = await withDbContext({ userId: null, storeIds: [], isMallStaff: false, customerId: c2.id }, (tx) => tx.order.count({ where: { storeId: A } }));
    expect(seen).toBe(0);
    const own = await getCustomerOrder(c1, mine[0]!.number);
    expect(own?.pickupCode).toMatch(/^\d{6}$/);
  });
});

describe("the counter", () => {
  it("hands over only with the customer's code and writes one sale", async () => {
    const [mine] = await listCustomerOrders(c1);
    const { rows } = await owner.query("SELECT id FROM orders WHERE number = $1", [mine!.number]);
    const id = rows[0].id as string;
    expect(await handOver(actor, id, "123456", "cash")).toEqual({ ok: false, errors: { _form: "wrongStatus" } });
    expect((await markReady(actor, id)).ok).toBe(true);
    expect(await markReady({ ...actor, storeId: B }, id)).toEqual({ ok: false, errors: { _form: "notFound" } });
    const code = pickupCode(customerSecret("pickup"), id);
    const wrong = code === "000000" ? "111111" : "000000";
    expect(await handOver(actor, id, wrong, "cash")).toEqual({ ok: false, errors: { code: "badCode" } });
    expect(await handOver(actor, id, code, "")).toEqual({ ok: false, errors: { method: "required" } });
    expect((await handOver(actor, id, code, "humo")).ok).toBe(true);
    expect(await level(variant)).toEqual({ on_hand: 1, reserved: 0 });
    const sale = await owner.query("SELECT channel, payment_method, total_uzs FROM sales WHERE order_id = $1", [id]);
    expect(sale.rows).toEqual([{ channel: "online", payment_method: "humo", total_uzs: 100000 }]);
    expect((await owner.query("SELECT qty FROM sale_items WHERE store_id = $1", [A])).rows).toEqual([{ qty: 2 }]);
    // A second hand-over changes nothing.
    expect((await handOver(actor, id, code, "cash")).ok).toBe(false);
    // The sales ledger is append-only for the app.
    await expect(withDbContext(asStore(A), (tx) => tx.$executeRaw`UPDATE sales SET total_uzs = 1 WHERE order_id = ${id}::uuid`)).rejects.toThrow();
  });

  it("the app cannot jump an order's status past the rules", async () => {
    const r = await order(c2, 1);
    expect(r.ok).toBe(true);
    await expect(withDbContext(asStore(A), (tx) => tx.$executeRaw`UPDATE orders SET status = 'picked_up' WHERE number = ${r.ok ? r.number : ""}`)).rejects.toThrow();
    expect((await cancelByCustomer(c2, r.ok ? r.number : "")).ok).toBe(true);
    expect(await level(variant)).toEqual({ on_hand: 1, reserved: 0 });
  });
});

describe("expiry and payments", () => {
  it("an uncollected order expires and frees its stock", async () => {
    const r = await order(c1, 1);
    expect(r.ok).toBe(true);
    expect(await level(variant)).toEqual({ on_hand: 1, reserved: 1 });
    await owner.query("UPDATE orders SET reserved_until = now() - interval '1 minute' WHERE number = $1", [r.ok ? r.number : ""]);
    expect(await expireOrders()).toBeGreaterThanOrEqual(1);
    const { rows } = await owner.query("SELECT status, cancel_reason FROM orders WHERE number = $1", [r.ok ? r.number : ""]);
    expect(rows[0]).toEqual({ status: "cancelled", cancel_reason: "expired" });
    expect(await level(variant)).toEqual({ on_hand: 1, reserved: 0 });
  });

  it("money for a closed order is refused; a refund cancels a paid one", async () => {
    const r = await order(c1, 1);
    const { rows } = await owner.query("SELECT id FROM orders WHERE number = $1", [r.ok ? r.number : ""]);
    const id = rows[0].id as string;
    // Pay-at-pickup orders start as "new": an online payment cannot land on them.
    await expect(withDbContext(asStore(A), (tx) => orderPaid(tx, id, new Date()))).rejects.toBeInstanceOf(OrderClosedError);
    await withDbContext(asStore(A), (tx) => orderRefunded(tx, id, new Date()));
    expect((await owner.query("SELECT status, cancel_reason FROM orders WHERE id = $1", [id])).rows[0]).toEqual({ status: "cancelled", cancel_reason: "refunded" });
    expect(await level(variant)).toEqual({ on_hand: 1, reserved: 0 });
  });
});
