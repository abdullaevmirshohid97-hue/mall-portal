// Integration tests for the fixes of the four-angle review of 1.0.x (2026-12-21)
// against the local Postgres. Run with: npm run test:db
// What they protect:
//   * the cart quote honours the mall's promo-code switch and reads codes like the till;
//   * a cart the database would refuse is refused with a message, not an error page;
//   * a hand-over takes stock that started being counted after checkout;
//   * an unpaid online order expires after its hold (15 min), not only pickups (72 h);
//   * a Click-paid order that cannot be fulfilled is refunded through Click and cancelled;
//   * a Click payment prepared but never completed is closed, so its order can expire;
//   * a Payme refund and a hand-over of the same order cannot both pass (row lock);
//   * the database refuses foreign customers on orders and till sales, a payment
//     for another total, key activation without the switch, forged key events,
//     and db_app cannot call product_sync_stock().
import "dotenv/config";
import { randomBytes, randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const sms: { to: string; text: string }[] = [];
vi.mock("./sms", () => ({
  sendSms: async (to: string, text: string) => {
    sms.push({ to, text });
    return "sent";
  },
}));

import { clickSign } from "@/lib/click";
import { pickupCode } from "@/lib/orders";
import { customerSecret, requestOtp, verifyOtp, type SiteCustomer } from "./customer-auth";
import { prisma, withDbContext } from "./db";
import { expireOrders, handOver, markReady, placeOrder, quoteCart, startOrderPayment, type OrderActor } from "./orders";
import { keyringFromEnv, sealSecret, secretAad } from "./payment-crypto";
import { clickWebhook, paymeWebhook, reconcilePayments } from "./payments";
import { refundUnfulfilledOrder } from "./returns";
import { moveStock } from "./stock";
import { dropTestStore } from "./test-cleanup";

process.env.BETTER_AUTH_SECRET ||= "test-secret-for-review-fixes-0123456789";
process.env.PAYMENT_MASTER_KEYS = `t1:${randomBytes(32).toString("base64")}`;
process.env.PAYMENT_MASTER_KEY_ID = "t1";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 6);
const A = randomUUID();
const B = randomUUID();
const staff = `rf-${run}`;
const actor: OrderActor = { userId: staff, storeId: A, enabled: true };
const CLICK_SECRET = `click-secret-${run}`;
const PAYME_SECRET = `payme-secret-${run}-xxxx`;
const SERVICE_ID = "7702";
const phone = `+99893${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`;
const phone2 = `+99895${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`;
const CODE = `RV${run.toUpperCase()}`;
let c: SiteCustomer;
let c2: SiteCustomer;
let fiscalVariant = "";
let plainVariant = "";
let clickKey = "";

const asStore = (storeId: string, customerId: string | null = null) => ({ userId: null, storeIds: [storeId], isMallStaff: false, customerId });
const level = async (v: string) => (await owner.query("SELECT on_hand, reserved FROM stock_levels WHERE variant_id = $1", [v])).rows[0];
const orderRow = async (number: string) => (await owner.query("SELECT * FROM orders WHERE number = $1", [number])).rows[0];
const codeFrom = (to: string) => /(\d{6})/.exec([...sms].reverse().find((m) => m.to === to)!.text)![1]!;
const sign = (p: Record<string, string>) => ({ ...p, sign_string: clickSign(p, CLICK_SECRET) });

async function newProduct(storeId: string, price: number, fiscal: boolean): Promise<string> {
  const { rows } = await owner.query(
    `INSERT INTO products (store_id, name, price_uzs, status, mxik, package_code, vat_percent, updated_at)
     VALUES ($1, $2, $3, 'published', $4, $5, $6, now()) RETURNING id`,
    [storeId, { uz: `Tovar ${run}` }, price, fiscal ? "10101001001000000" : null, fiscal ? "1500123" : null, fiscal ? 12 : null],
  );
  return (await owner.query("SELECT id FROM product_variants WHERE product_id = $1", [rows[0].id])).rows[0].id;
}

async function signIn(p: string): Promise<SiteCustomer> {
  expect((await requestOtp(p, `10.8.${run.length}.1`, "uz")).ok).toBe(true);
  const r = await verifyOtp(p, codeFrom(p), "10.8.0.1", "vitest");
  if (!r.ok) throw new Error("sign-in failed");
  return { id: r.customerId, phone: p, name: null };
}

/** An online Click order of 1 piece with its payment row; returns the order number and payment id. */
async function clickOrder(): Promise<{ number: string; paymentId: string; orderId: string; total: number }> {
  const r = await placeOrder(c, [{ variantId: fiscalVariant, qty: 1 }], { name: "Ali", phone: c.phone, fulfilment: "pickup", payMode: "online", provider: "click" });
  if (!r.ok) throw new Error(`order: ${JSON.stringify(r.errors)}`);
  const pay = await startOrderPayment(c, r.number, "uz");
  expect(pay.ok).toBe(true);
  const o = await orderRow(r.number);
  const p = await owner.query("SELECT id FROM payments WHERE order_id = $1 ORDER BY created_at DESC LIMIT 1", [o.id]);
  return { number: r.number, paymentId: p.rows[0].id, orderId: o.id, total: o.total_uzs };
}

const clickBase = (paymentId: string, total: number, transId: string) => ({
  click_trans_id: transId,
  service_id: SERVICE_ID,
  click_paydoc_id: "1",
  merchant_trans_id: paymentId,
  amount: `${total}.00`,
  error: "0",
  error_note: "Success",
  sign_time: "2026-12-21 10:00:00",
});

beforeAll(async () => {
  await owner.connect();
  await owner.query(`INSERT INTO users (id, name, email, role, updated_at) VALUES ($1, $1, $2, 'tenant', now())`, [staff, `${staff}@test.local`]);
  await owner.query(`INSERT INTO stores (id, slug, name, status, updated_at) VALUES ($1, $2, $3, 'published', now()), ($4, $5, $3, 'published', now())`, [
    A,
    `rf-a-${run}`,
    { uz: `Ko'rik ${run}` },
    B,
    `rf-b-${run}`,
  ]);
  await owner.query(
    `INSERT INTO store_permissions (store_id, requires_review, can_promo_code, can_manage_payments, payments_enabled, updated_at)
     VALUES ($1, false, true, true, true, now()), ($2, false, false, true, false, now())`,
    [A, B],
  );
  fiscalVariant = await newProduct(A, 50_000, true);
  plainVariant = await newProduct(A, 30_000, false);
  await withDbContext(asStore(A), (tx) => moveStock(tx, { storeId: A, variantId: fiscalVariant, kind: "receipt", qty: 20 }));
  const sealed = sealSecret(CLICK_SECRET, secretAad(A, "click"), keyringFromEnv());
  clickKey = (
    await owner.query(
      `INSERT INTO payment_credentials (store_id, provider, version, public_config, secret_ciphertext, fingerprint, master_key_id) VALUES ($1, 'click', 0, $2, $3, '…test', $4) RETURNING id`,
      [A, { serviceId: SERVICE_ID, merchantId: "11", merchantUserId: "22" }, sealed.ciphertext, sealed.masterKeyId],
    )
  ).rows[0].id;
  await owner.query("UPDATE payment_credentials SET tested_at = now(), status = 'active', activated_at = now() WHERE id = $1", [clickKey]);
  const paymeSealed = sealSecret(PAYME_SECRET, secretAad(A, "payme"), keyringFromEnv());
  await owner.query(
    `INSERT INTO payment_credentials (store_id, provider, version, public_config, secret_ciphertext, fingerprint, master_key_id) VALUES ($1, 'payme', 0, $2, $3, '…test', $4)`,
    [A, { merchantId: "b".repeat(24) }, paymeSealed.ciphertext, paymeSealed.masterKeyId],
  );
  await owner.query("UPDATE payment_credentials SET tested_at = now(), status = 'active', activated_at = now() WHERE store_id = $1 AND provider = 'payme'", [A]);
  await owner.query(
    `INSERT INTO promo_codes (store_id, code, kind, value, starts_at, ends_at, updated_at) VALUES ($1, $2, 'percent', 10, now() - interval '1 hour', now() + interval '1 day', now())`,
    [A, CODE],
  );
  c = await signIn(phone);
  c2 = await signIn(phone2);
});

afterAll(async () => {
  for (const sql of [
    "DELETE FROM fiscal_receipts WHERE store_id = ANY($1::uuid[])",
    "DELETE FROM payment_transactions WHERE store_id = ANY($1::uuid[])",
    "DELETE FROM payments WHERE store_id = ANY($1::uuid[])",
    "DELETE FROM payment_credential_events WHERE store_id = ANY($1::uuid[])",
    "DELETE FROM payment_credentials WHERE store_id = ANY($1::uuid[])",
    "DELETE FROM promo_redemptions WHERE store_id = ANY($1::uuid[])",
    "DELETE FROM promo_codes WHERE store_id = ANY($1::uuid[])",
  ])
    await owner.query(sql, [[A, B]]).catch((e: Error) => console.warn(sql, e.message));
  await dropTestStore(owner, A);
  await dropTestStore(owner, B);
  await owner.query("DELETE FROM customer_sessions WHERE customer_id IN (SELECT id FROM customers WHERE phone = ANY($1))", [[phone, phone2]]);
  await owner.query("DELETE FROM customer_otps WHERE phone = ANY($1)", [[phone, phone2]]);
  await owner.query("DELETE FROM customers WHERE phone = ANY($1)", [[phone, phone2]]);
  await owner.query("DELETE FROM users WHERE id = $1", [staff]);
  await owner.end();
  await prisma.$disconnect();
});

describe("cart quote", () => {
  it("reads a promo code like the till and honours the mall's switch", async () => {
    const typed = ` ${CODE.slice(0, 4).toLowerCase()} ${CODE.slice(4)} `;
    const on = await quoteCart([{ variantId: plainVariant, qty: 1 }], typed);
    expect(on.ok && on.quote.promo).toMatchObject({ code: CODE, ok: true });
    expect(on.ok && on.quote.discountUzs).toBe(3000);

    await owner.query("UPDATE store_permissions SET can_promo_code = false WHERE store_id = $1", [A]);
    const off = await quoteCart([{ variantId: plainVariant, qty: 1 }], CODE);
    expect(off.ok && off.quote.promo).toMatchObject({ ok: false, error: "promoOff" });
    expect(off.ok && off.quote.discountUzs).toBe(0);
    const placed = await placeOrder(c, [{ variantId: plainVariant, qty: 1 }], { name: "Ali", phone: c.phone, fulfilment: "pickup", payMode: "on_pickup", promoCode: CODE });
    expect(placed).toEqual({ ok: false, errors: { promoCode: "promoOff" } });
    await owner.query("UPDATE store_permissions SET can_promo_code = true WHERE store_id = $1", [A]);
  });

  it("refuses a cart above the order ceiling instead of failing at checkout", async () => {
    const phoneVariant = await newProduct(A, 15_000_000, false);
    expect(await quoteCart([{ variantId: phoneVariant, qty: 7 }])).toEqual({ ok: false, error: "tooLarge" });
    expect(await placeOrder(c, [{ variantId: phoneVariant, qty: 7 }], { name: "Ali", phone: c.phone, fulfilment: "pickup", payMode: "on_pickup" })).toEqual({
      ok: false,
      errors: { _form: "tooLarge" },
    });
  });
});

describe("hand-over and expiry", () => {
  it("a hand-over takes pieces whose product started being counted after checkout", async () => {
    const v = await newProduct(A, 40_000, false);
    const r = await placeOrder(c, [{ variantId: v, qty: 3 }], { name: "Ali", phone: c.phone, fulfilment: "pickup", payMode: "on_pickup" });
    expect(r.ok).toBe(true);
    const o = await orderRow(r.ok ? r.number : "");
    // The store records its first delivery: the product becomes tracked.
    await withDbContext(asStore(A), (tx) => moveStock(tx, { storeId: A, variantId: v, kind: "receipt", qty: 10 }));
    expect((await markReady(actor, o.id)).ok).toBe(true);
    expect((await handOver(actor, o.id, pickupCode(customerSecret("pickup"), o.id), "cash")).ok).toBe(true);
    expect(await level(v)).toEqual({ on_hand: 7, reserved: 0 });
  });

  it("an unpaid online order expires after its hold and frees its stock", async () => {
    const before = await level(fiscalVariant);
    const r = await placeOrder(c, [{ variantId: fiscalVariant, qty: 2 }], { name: "Ali", phone: c.phone, fulfilment: "pickup", payMode: "online", provider: "click" });
    expect(r.ok).toBe(true);
    const o = await orderRow(r.ok ? r.number : "");
    expect(o.status).toBe("pending_payment");
    expect((await level(fiscalVariant)).reserved).toBe(before.reserved + 2);
    await owner.query("UPDATE orders SET reserved_until = now() - interval '1 minute' WHERE id = $1", [o.id]);
    expect(await expireOrders(undefined, [A])).toBeGreaterThanOrEqual(1);
    expect(await orderRow(o.number)).toMatchObject({ status: "cancelled", cancel_reason: "expired" });
    expect((await level(fiscalVariant)).reserved).toBe(before.reserved);
  });
});

describe("Click", () => {
  it("a paid order the store cannot fulfil is refunded through Click and cancelled", async () => {
    const before = await level(fiscalVariant);
    const o = await clickOrder();
    const trans = `8${Date.now() % 1_000_000}`;
    const prep = await clickWebhook(A, sign({ ...clickBase(o.paymentId, o.total, trans), action: "0" }));
    expect(prep.error).toBe(0);
    const done = await clickWebhook(A, sign({ ...clickBase(o.paymentId, o.total, trans), action: "1", merchant_prepare_id: String(prep.merchant_prepare_id) }));
    expect(done.error).toBe(0);
    expect(await orderRow(o.number)).toMatchObject({ status: "new" });

    // Click says no: nothing changes.
    const refused = async () => new Response(JSON.stringify({ error_code: -5017, error_note: "nope" }), { status: 200 });
    expect(await refundUnfulfilledOrder(actor, o.orderId, "damaged", refused)).toEqual({ ok: false, errors: { _form: "providerFailed" } });
    expect(await orderRow(o.number)).toMatchObject({ status: "new" });

    const calls: string[] = [];
    const ok = async (url: string) => {
      calls.push(url);
      return new Response(JSON.stringify({ error_code: 0 }), { status: 200 });
    };
    expect(await refundUnfulfilledOrder(actor, o.orderId, "damaged", ok)).toEqual({ ok: true, id: o.orderId });
    expect(calls[0]).toContain(`/payment/reversal/${SERVICE_ID}/${trans}`);
    expect(await orderRow(o.number)).toMatchObject({ status: "cancelled", cancel_reason: "refunded" });
    expect((await owner.query("SELECT status FROM payments WHERE id = $1", [o.paymentId])).rows[0].status).toBe("refunded");
    expect((await level(fiscalVariant)).reserved).toBe(before.reserved);
  });

  it("a prepared but never completed Click payment closes, then its order expires", async () => {
    const o = await clickOrder();
    const prep = await clickWebhook(A, sign({ ...clickBase(o.paymentId, o.total, `7${Date.now() % 1_000_000}`), action: "0" }));
    expect(prep.error).toBe(0);
    await owner.query("UPDATE orders SET reserved_until = now() - interval '1 minute' WHERE id = $1", [o.orderId]);
    // While the provider may still complete it, the order waits.
    await expireOrders(undefined, [A]);
    expect(await orderRow(o.number)).toMatchObject({ status: "pending_payment" });

    await owner.query("UPDATE payments SET expires_at = now() - interval '2 hours' WHERE id = $1", [o.paymentId]);
    const r = await reconcilePayments(undefined, [A]);
    expect(r.clickClosed).toBeGreaterThanOrEqual(1);
    await expireOrders(undefined, [A]);
    expect(await orderRow(o.number)).toMatchObject({ status: "cancelled", cancel_reason: "expired" });
  });
});

describe("Payme refund against hand-over", () => {
  it("a refund that arrives while the order is being handed over is refused", async () => {
    const r = await placeOrder(c, [{ variantId: fiscalVariant, qty: 1 }], { name: "Ali", phone: c.phone, fulfilment: "pickup", payMode: "online", provider: "payme" });
    expect(r.ok).toBe(true);
    const number = r.ok ? r.number : "";
    expect((await startOrderPayment(c, number, "uz")).ok).toBe(true);
    const o = await orderRow(number);
    const pid = (await owner.query("SELECT id FROM payments WHERE order_id = $1 ORDER BY created_at DESC LIMIT 1", [o.id])).rows[0].id;
    const auth = `Basic ${Buffer.from(`Paycom:${PAYME_SECRET}`).toString("base64")}`;
    const rpc = (method: string, params: Record<string, unknown>) => ({ jsonrpc: "2.0", id: 1, method, params });
    const amount = o.total_uzs * 100;
    const txn = `pm${run}r`;
    expect((await paymeWebhook(A, auth, rpc("CreateTransaction", { id: txn, time: Date.now(), amount, account: { payment_id: pid } }))).error).toBeUndefined();
    expect((await paymeWebhook(A, auth, rpc("PerformTransaction", { id: txn }))).error).toBeUndefined();
    expect((await markReady(actor, o.id)).ok).toBe(true);

    // The store's hand-over holds the order row; Payme's cancel arrives meanwhile.
    const counter = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
    await counter.connect();
    await counter.query("BEGIN");
    await counter.query("SELECT id FROM orders WHERE id = $1 FOR UPDATE", [o.id]);
    const cancel = paymeWebhook(A, auth, rpc("CancelTransaction", { id: txn, reason: 5 }));
    await new Promise((res) => setTimeout(res, 300));
    await counter.query("UPDATE orders SET status = 'picked_up', picked_up_at = now() WHERE id = $1", [o.id]);
    await counter.query("COMMIT");
    await counter.end();

    expect((await cancel).error?.code).toBe(-31007);
    expect(await orderRow(number)).toMatchObject({ status: "picked_up" });
    expect((await owner.query("SELECT status FROM payments WHERE id = $1", [pid])).rows[0].status).toBe("paid");
  });
});

describe("database guards", () => {
  it("an order is written only for the signed-in customer", async () => {
    await expect(
      withDbContext(asStore(A, c.id), (tx) =>
        tx.order.create({
          data: { number: `${run.slice(0, 4).toUpperCase()}-TEST`, storeId: A, customerId: c2.id, status: "new", fulfilment: "pickup", payMode: "on_pickup", contactName: "X", contactPhone: c2.phone, subtotalUzs: 1000, totalUzs: 1000, reservedUntil: new Date() },
        }),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("the app cannot link a till sale to a customer", async () => {
    await expect(
      withDbContext(asStore(A), (tx) => tx.sale.create({ data: { storeId: A, channel: "till", customerId: c2.id, paymentMethod: "cash", subtotalUzs: 1000, totalUzs: 1000, idemKey: randomUUID() } })),
    ).rejects.toThrow(/consent/);
  });

  it("an order payment must be for the order's own total", async () => {
    const r = await placeOrder(c, [{ variantId: fiscalVariant, qty: 1 }], { name: "Ali", phone: c.phone, fulfilment: "pickup", payMode: "online", provider: "click" });
    const o = await orderRow(r.ok ? r.number : "");
    await expect(
      withDbContext(asStore(A), (tx) =>
        tx.payment.create({ data: { storeId: A, provider: "click", credentialId: clickKey, purpose: "order", orderId: o.id, amountUzs: o.total_uzs - 1000, expiresAt: new Date(Date.now() + 60_000) } }),
      ),
    ).rejects.toThrow(/total differs/);
  });

  it("db_app cannot call product_sync_stock()", async () => {
    const { rows } = await owner.query("SELECT has_function_privilege('db_app', 'product_sync_stock(uuid)', 'EXECUTE') AS ok");
    expect(rows[0].ok).toBe(false);
  });

  it("without the store's switch a key can record a test but not be activated", async () => {
    await owner.query("UPDATE store_permissions SET can_manage_payments = true WHERE store_id = $1", [B]);
    const sealed = sealSecret("b-secret", secretAad(B, "click"), keyringFromEnv());
    const key = (
      await owner.query(
        `INSERT INTO payment_credentials (store_id, provider, version, public_config, secret_ciphertext, fingerprint, master_key_id) VALUES ($1, 'click', 0, '{}', $2, '…test', $3) RETURNING id`,
        [B, sealed.ciphertext, sealed.masterKeyId],
      )
    ).rows[0].id;
    await owner.query("UPDATE store_permissions SET can_manage_payments = false WHERE store_id = $1", [B]);
    await expect(
      withDbContext(asStore(B), (tx) => tx.paymentCredential.update({ where: { id: key }, data: { testedAt: new Date(), status: "active", activatedAt: new Date() } })),
    ).rejects.toThrow(/may not manage/);
    await withDbContext(asStore(B), (tx) => tx.paymentCredential.update({ where: { id: key }, data: { testedAt: new Date() } }));
  });

  it("a key event names its real author", async () => {
    const ctx = { userId: staff, storeIds: [A], isMallStaff: false };
    await expect(
      withDbContext(ctx, (tx) => tx.paymentCredentialEvent.create({ data: { credentialId: clickKey, storeId: A, event: "revoked", actorId: "someone-else" } })),
    ).rejects.toThrow(/own author/);
    await withDbContext(ctx, (tx) => tx.paymentCredentialEvent.create({ data: { credentialId: clickKey, storeId: A, event: "tested", actorId: staff } }));
  });
});
