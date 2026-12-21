// Integration tests for returns and reviews (Stage 12; F24, F25) against the local Postgres.
// Run with: npm run test:db
// What they protect:
//   * a return never gives back more than was paid, nor a line more times than bought
//     (checked by the service AND by the database);
//   * only the customer's own collected order, only within the rule's days;
//   * a store rule cannot be shorter than the mall minimum;
//   * the provider refunds a whole online order: Click by our reversal call,
//     Payme by its CancelTransaction, refused for a collected order without a return;
//   * only the customer who collected an order may rate it; the store only replies.
import "dotenv/config";
import { randomBytes, randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pickupCode } from "@/lib/orders";
import { SUPERADMIN_ACCESS } from "@/lib/permissions";
import { customerSecret, type SiteCustomer } from "./customer-auth";
import { prisma, withDbContext } from "./db";
import { handOver, markReady, placeOrder, startOrderPayment, type OrderActor } from "./orders";
import { keyringFromEnv, sealSecret, secretAad } from "./payment-crypto";
import { paymeWebhook, prismaRepo } from "./payments";
import {
  approveReturn,
  clickRefund,
  customerAfterSale,
  listStoreReturns,
  moderateReview,
  rejectReturn,
  replyToReview,
  requestReturn,
  reviewQueue,
  saveStorePolicy,
  storeRating,
  submitReview,
  withdrawReturn,
} from "./returns";
import { moveStock } from "./stock";

process.env.PAYMENT_MASTER_KEYS = `t1:${randomBytes(32).toString("base64")}`;
process.env.PAYMENT_MASTER_KEY_ID = "t1";
process.env.BETTER_AUTH_SECRET ||= "test-secret-for-returns-db-test-0123456789";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 6);
const A = randomUUID();
const staff = `rs-${run}`;
const actor: OrderActor = { userId: staff, storeId: A, enabled: true };
const PAYME_SECRET = `payme-secret-${run}-xxxx`;
const digits = () => String(Math.floor(Math.random() * 1e7)).padStart(7, "0");
const phones = [`+99891${digits()}`, `+99891${digits()}`];
const asStore = { userId: null, storeIds: [A], isMallStaff: false };
let alice: SiteCustomer;
let bob: SiteCustomer;
let variant = "";

async function addKey(provider: "payme" | "click", secret: string, publicConfig: object) {
  const sealed = sealSecret(secret, secretAad(A, provider), keyringFromEnv());
  const { rows } = await owner.query(
    `INSERT INTO payment_credentials (store_id, provider, version, public_config, secret_ciphertext, fingerprint, master_key_id)
     VALUES ($1, $2, 0, $3, $4, '…test', $5) RETURNING id`,
    [A, provider, publicConfig, sealed.ciphertext, sealed.masterKeyId],
  );
  await owner.query("UPDATE payment_credentials SET tested_at = now() WHERE id = $1", [rows[0].id]);
  await owner.query("UPDATE payment_credentials SET status = 'active', activated_at = now() WHERE id = $1", [rows[0].id]);
}

const stock = async () => Number((await owner.query("SELECT on_hand FROM stock_levels WHERE variant_id = $1", [variant])).rows[0].on_hand);
const orderId = async (number: string) => (await owner.query("SELECT id FROM orders WHERE number = $1", [number])).rows[0].id as string;

/** Places, pays (if online) and hands over an order; returns its number. */
async function collected(c: SiteCustomer, qty: number, pay: "on_pickup" | "click" | "payme"): Promise<string> {
  const placed = await placeOrder(c, [{ variantId: variant, qty }], { name: "Aziza Karimova", phone: c.phone, fulfilment: "pickup", payMode: pay === "on_pickup" ? "on_pickup" : "online", provider: pay === "on_pickup" ? "" : pay });
  if (!placed.ok) throw new Error(JSON.stringify(placed));
  const id = await orderId(placed.number);
  if (pay === "click") {
    expect((await startOrderPayment(c, placed.number, "uz")).ok).toBe(true);
    const paymentId = (await owner.query("SELECT id FROM payments WHERE order_id = $1", [id])).rows[0].id;
    await withDbContext(asStore, async (tx) => {
      const repo = prismaRepo(tx, A, "click");
      const signer = (await tx.paymentCredential.findFirst({ where: { storeId: A, provider: "click" }, select: { id: true } }))!;
      const t = await repo.createTxn((await repo.payment(paymentId))!, { providerTxnId: `55${digits()}`, providerTime: null, createTime: BigInt(Date.now()), signerId: signer.id });
      await repo.performTxn(t, BigInt(Date.now()));
    });
  }
  if (pay === "payme") {
    expect((await startOrderPayment(c, placed.number, "uz")).ok).toBe(true);
    const p = (await owner.query("SELECT id, amount_uzs FROM payments WHERE order_id = $1", [id])).rows[0];
    const txn = `rt${run}${digits()}`;
    expect((await paymeRpc("CreateTransaction", { id: txn, time: Date.now(), amount: p.amount_uzs * 100, account: { payment_id: p.id } })).result).toBeTruthy();
    expect((await paymeRpc("PerformTransaction", { id: txn })).result).toMatchObject({ state: 2 });
  }
  expect((await markReady(actor, id)).ok).toBe(true);
  const r = await handOver(actor, id, pickupCode(customerSecret("pickup"), id), "cash");
  if (!r.ok) throw new Error(JSON.stringify(r));
  return placed.number;
}

const paymeRpc = (method: string, params: object) =>
  paymeWebhook(A, `Basic ${Buffer.from(`Paycom:${PAYME_SECRET}`).toString("base64")}`, { jsonrpc: "2.0", id: 1, method, params });

const ask = (c: SiteCustomer, number: string, qty: Record<string, number>, reason = "size") =>
  requestReturn(c, { number, reason, description: "O'lchami to'g'ri kelmadi", qty: Object.fromEntries(Object.entries(qty).map(([k, v]) => [k, String(v)])) }, null);

beforeAll(async () => {
  await owner.connect();
  await owner.query(`INSERT INTO users (id, name, email, role, updated_at) VALUES ($1, $1, $2, 'tenant', now())`, [staff, `${staff}@test.local`]);
  await owner.query(`INSERT INTO stores (id, slug, name, status, updated_at) VALUES ($1, $2, $3, 'published', now())`, [A, `ret-${run}`, { uz: `Qaytarish ${run}` }]);
  await owner.query(`INSERT INTO store_permissions (store_id, requires_review, can_manage_payments, payments_enabled, pickup_enabled, updated_at) VALUES ($1, false, true, true, true, now())`, [A]);
  await addKey("payme", PAYME_SECRET, { merchantId: "c".repeat(24) });
  await addKey("click", `click-secret-${run}`, { serviceId: "7703", merchantId: "11", merchantUserId: "22" });
  const p = await owner.query(
    `INSERT INTO products (store_id, name, price_uzs, status, mxik, package_code, vat_percent, track_stock, updated_at) VALUES ($1, $2, 100000, 'published', '06203001001000000', '1505467', 12, true, now()) RETURNING id`,
    [A, { uz: `Ko'ylak ${run}` }],
  );
  variant = (await owner.query("SELECT id FROM product_variants WHERE product_id = $1", [p.rows[0].id])).rows[0].id;
  await withDbContext(asStore, (tx) => moveStock(tx, { storeId: A, variantId: variant, kind: "receipt", qty: 50 }));
  const ids: string[] = [];
  for (const ph of phones) ids.push((await owner.query("INSERT INTO customers (phone, consent_at) VALUES ($1, now()) RETURNING id", [ph])).rows[0].id);
  alice = { id: ids[0]!, phone: phones[0]!, name: null };
  bob = { id: ids[1]!, phone: phones[1]!, name: null };
});

afterAll(async () => {
  for (const sql of [
    "DELETE FROM reviews WHERE store_id = $1",
    "DELETE FROM return_items WHERE store_id = $1",
    "DELETE FROM returns WHERE store_id = $1",
    "DELETE FROM return_policies WHERE store_id = $1",
    "DELETE FROM fiscal_receipts WHERE store_id = $1",
    "DELETE FROM sale_items WHERE store_id = $1",
    "DELETE FROM sales WHERE store_id = $1",
    "DELETE FROM payment_transactions WHERE store_id = $1",
    "DELETE FROM payments WHERE store_id = $1",
    "DELETE FROM payment_credential_events WHERE store_id = $1",
    "DELETE FROM payment_credentials WHERE store_id = $1",
    "DELETE FROM order_items WHERE store_id = $1",
    "DELETE FROM orders WHERE store_id = $1",
    "DELETE FROM stock_movements WHERE store_id = $1",
    "DELETE FROM audit_log WHERE store_id = $1",
    "DELETE FROM stores WHERE id = $1",
  ])
    await owner.query(sql, [A]).catch((e) => console.warn(sql, e.message));
  await owner.query("DELETE FROM audit_log WHERE actor_id = ANY($1)", [[alice.id, bob.id, staff]]).catch(() => {});
  await owner.query("DELETE FROM customers WHERE phone = ANY($1)", [phones]);
  await owner.query("DELETE FROM users WHERE id = $1", [staff]);
  await owner.end();
  await prisma.$disconnect();
});

describe("return rules", () => {
  it("a store may only make the mall minimum longer", async () => {
    const mall = Number((await owner.query("SELECT days FROM return_policies WHERE store_id IS NULL")).rows[0].days);
    if (mall > 0) expect(await saveStorePolicy(actor, { days: String(mall - 1), terms: {} })).toEqual({ ok: false, errors: { days: "belowMall" } });
    expect((await saveStorePolicy(actor, { days: String(mall + 4), terms: { uz: "Yorlig'i bilan" } })).ok).toBe(true);
    expect((await owner.query("SELECT return_days($1) AS d", [A])).rows[0].d).toBe(mall + 4);
    // The database refuses it even without the service.
    if (mall > 0) await expect(withDbContext(asStore, (tx) => tx.returnPolicy.update({ where: { storeId: A }, data: { days: mall - 1 } }))).rejects.toThrow();
  });
});

describe("cash returns", () => {
  let number = "";
  let item = "";

  it("only the customer's own collected order can be returned", async () => {
    number = await collected(alice, 3, "on_pickup");
    const info = await customerAfterSale(alice, number);
    item = info!.lines[0]!.itemId;
    expect(info).toMatchObject({ open: true, lines: [{ qty: 3, returnable: 3 }] });
    expect(await customerAfterSale(bob, number)).toBeNull();
    expect(await ask(bob, number, { [item]: 1 })).toEqual({ ok: false, errors: { _form: "notFound" } });
    // Bob cannot write a row for Alice's order straight into the table either.
    const o = await owner.query("SELECT o.id, s.id AS sale_id FROM orders o JOIN sales s ON s.order_id = o.id WHERE o.number = $1", [number]);
    await expect(
      withDbContext({ userId: null, storeIds: [], isMallStaff: false, customerId: bob.id }, (tx) =>
        tx.return.create({ data: { storeId: A, orderId: o.rows[0].id, customerId: bob.id, saleId: o.rows[0].sale_id, reason: "other", description: "begona buyurtma", refundUzs: 1000 } }),
      ),
    ).rejects.toThrow();
  });

  it("a part goes back in cash, stock returns, and the rest cannot pass what was bought", async () => {
    const before = await stock();
    const r = await ask(alice, number, { [item]: 2 });
    expect(r.ok).toBe(true);
    expect(await ask(alice, number, { [item]: 1 })).toEqual({ ok: false, errors: { _form: "alreadyRequested" } });
    const open = await listStoreReturns(actor);
    expect(open.find((x) => x.id === (r.ok ? r.id : ""))).toMatchObject({ refundUzs: 200000, providerOk: false });
    expect(await approveReturn(actor, r.ok ? r.id : "", "provider", "on")).toEqual({ ok: false, errors: { method: "providerNotPossible" } });
    expect((await approveReturn(actor, r.ok ? r.id : "", "cash", "on")).ok).toBe(true);
    expect(await stock()).toBe(before + 2);
    expect(await ask(alice, number, { [item]: 2 })).toEqual({ ok: false, errors: { lines: "tooManyPieces" } });
    const last = await ask(alice, number, { [item]: 1 });
    expect(last.ok).toBe(true);
    expect(await rejectReturn(actor, last.ok ? last.id : "", "x")).toEqual({ ok: false, errors: { note: "reasonRequired" } });
    expect((await withdrawReturn(alice, last.ok ? last.id : "")).ok).toBe(true);
  });

  it("the database refuses more money back than was paid", async () => {
    const oid = await orderId(number);
    const sale = (await owner.query("SELECT s.id, si.id AS line FROM sales s JOIN sale_items si ON si.sale_id = s.id WHERE s.order_id = $1", [oid])).rows[0];
    await expect(
      withDbContext({ userId: null, storeIds: [], isMallStaff: false, customerId: alice.id }, async (tx) => {
        const ret = await tx.return.create({ data: { storeId: A, orderId: oid, customerId: alice.id, saleId: sale.id, reason: "other", description: "ortiqcha pul so'rash", refundUzs: 200000 } });
        await tx.returnItem.create({ data: { returnId: ret.id, storeId: A, orderItemId: item, saleItemId: sale.line, qty: 1, amountUzs: 200000 } });
      }),
    ).rejects.toThrow(/more|line|returned/);
    expect(Number((await owner.query("SELECT coalesce(sum(refund_uzs),0) AS s FROM returns WHERE order_id = $1 AND status NOT IN ('rejected','withdrawn')", [oid])).rows[0].s)).toBe(200000);
  });

  it("no return after the period", async () => {
    const n = await collected(alice, 1, "on_pickup");
    await owner.query("UPDATE orders SET picked_up_at = picked_up_at - interval '400 days' WHERE number = $1", [n]);
    const info = await customerAfterSale(alice, n);
    expect(info?.open).toBe(false);
    expect(await ask(alice, n, { [info!.lines[0]!.itemId]: 1 })).toEqual({ ok: false, errors: { _form: "periodOver" } });
  });
});

describe("provider refunds", () => {
  it("Click: a whole online order is reversed; a failed call can be retried", async () => {
    const number = await collected(alice, 2, "click");
    const item = (await customerAfterSale(alice, number))!.lines[0]!.itemId;
    const r = await ask(alice, number, { [item]: 2 }, "defect");
    const id = r.ok ? r.id! : "";
    expect((await listStoreReturns(actor)).find((x) => x.id === id)?.providerOk).toBe(true);
    const calls: string[] = [];
    const down = async (url: string) => {
      calls.push(url);
      return new Response("busy", { status: 503 });
    };
    expect((await approveReturn(actor, id, "provider", "", down)).ok).toBe(true);
    expect((await owner.query("SELECT status, restock FROM returns WHERE id = $1", [id])).rows[0]).toEqual({ status: "approved", restock: false });
    expect(calls[0]).toMatch(/\/payment\/reversal\/7703\/55\d{7}$/);
    const ok = async (url: string, init: RequestInit) => {
      calls.push(`${init.method} ${url}`);
      return Response.json({ error_code: 0, error_note: "Success" });
    };
    expect((await clickRefund(actor, id, ok)).ok).toBe(true);
    expect((await owner.query("SELECT status FROM returns WHERE id = $1", [id])).rows[0].status).toBe("refunded");
    expect((await owner.query("SELECT p.status FROM payments p JOIN orders o ON o.id = p.order_id WHERE o.number = $1", [number])).rows[0].status).toBe("refunded");
    expect(calls[1]).toMatch(/^DELETE /);
  });

  it("Payme: a collected order is refused until the store accepts a whole return", async () => {
    const number = await collected(bob, 1, "payme");
    const txn = (await owner.query("SELECT t.provider_txn_id FROM payment_transactions t JOIN payments p ON p.id = t.payment_id JOIN orders o ON o.id = p.order_id WHERE o.number = $1", [number])).rows[0].provider_txn_id;
    expect((await paymeRpc("CancelTransaction", { id: txn, reason: 5 })).error?.code).toBe(-31007);
    const item = (await customerAfterSale(bob, number))!.lines[0]!.itemId;
    const r = await ask(bob, number, { [item]: 1 }, "disliked");
    expect((await approveReturn(actor, r.ok ? r.id : "", "provider", "on")).ok).toBe(true);
    expect((await paymeRpc("CancelTransaction", { id: txn, reason: 5 })).result).toMatchObject({ state: -2 });
    expect((await owner.query("SELECT status FROM returns WHERE id = $1", [r.ok ? r.id : ""])).rows[0].status).toBe("refunded");
  });
});

describe("reviews", () => {
  it("only the customer of a collected order rates it, once; the store only replies", async () => {
    const number = await collected(alice, 1, "on_pickup");
    expect(await submitReview(bob, { number, rating: "1", body: "" })).toEqual({ ok: false, errors: { _form: "notFound" } });
    const oid = await orderId(number);
    await expect(
      withDbContext({ userId: null, storeIds: [], isMallStaff: false, customerId: bob.id }, (tx) =>
        tx.review.create({ data: { storeId: A, orderId: oid, customerId: bob.id, authorName: "Bob", rating: 1, status: "published" } }),
      ),
    ).rejects.toThrow();
    const r = await submitReview(alice, { number, rating: "5", body: "" });
    expect(r.ok).toBe(true);
    expect(await submitReview(alice, { number, rating: "4", body: "" })).toEqual({ ok: false, errors: { _form: "alreadyReviewed" } });
    const rating = await storeRating(A);
    expect(rating).toMatchObject({ average: 5, count: 1, reviews: [{ authorName: "Aziza", rating: 5 }] });
    const id = r.ok ? r.id! : "";
    expect((await replyToReview(actor, id, "Rahmat!")).ok).toBe(true);
    // The store cannot hide a review or change its stars.
    await expect(withDbContext({ userId: staff, storeIds: [A], isMallStaff: false }, (tx) => tx.review.update({ where: { id }, data: { status: "hidden", hideReason: "yoqmadi" } }))).rejects.toThrow();
    await expect(withDbContext({ userId: staff, storeIds: [A], isMallStaff: false }, (tx) => tx.review.update({ where: { id }, data: { rating: 1 } }))).rejects.toThrow();
  });

  it("words wait for the mall", async () => {
    const number = await collected(bob, 1, "on_pickup");
    const r = await submitReview(bob, { number, rating: "2", body: "Kutish uzoq bo'ldi" });
    const id = r.ok ? r.id! : "";
    const mall = { userId: staff, access: SUPERADMIN_ACCESS };
    expect((await reviewQueue(mall))?.some((x) => x.id === id)).toBe(true);
    expect((await storeRating(A)).count).toBe(1);
    expect(await moderateReview(mall, id, "hide", "")).toEqual({ ok: false, errors: { reason: "reasonRequired" } });
    expect((await moderateReview(mall, id, "publish", "")).ok).toBe(true);
    expect(await storeRating(A)).toMatchObject({ average: 3.5, count: 2 });
  });

  it("a customer cannot approve or refund their own request in the database (S18 review)", async () => {
    const number = await collected(alice, 1, "on_pickup");
    const info = await customerAfterSale(alice, number);
    expect((await ask(alice, number, { [info!.lines[0]!.itemId]: 1 })).ok).toBe(true);
    const id = (await owner.query("SELECT r.id FROM returns r JOIN orders o ON o.id = r.order_id WHERE o.number = $1", [number])).rows[0].id;
    const asAlice = { userId: null, storeIds: [], isMallStaff: false, customerId: alice.id };
    await expect(withDbContext(asAlice, (tx) => tx.return.update({ where: { id }, data: { status: "refunded", refundMethod: "cash" } }))).rejects.toThrow(/only withdraw/);
    await expect(withDbContext(asAlice, (tx) => tx.return.update({ where: { id }, data: { restock: true } }))).rejects.toThrow(/only withdraw/);
    expect((await withdrawReturn(alice, id)).ok).toBe(true);
  });
});
