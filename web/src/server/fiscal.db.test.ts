// Integration tests for fiscal receipts (Stage 11; F30) against the local Postgres.
// Run with: npm run test:db
// What they protect:
//   * no online payment for goods without MXIK / package code / VAT;
//   * the Payme "detail" adds up to exactly the amount paid;
//   * a paid order always gets a receipt row in the same transaction as the money;
//   * the Click worker retries with waits, gives up into the mall's list, and the
//     receipt link reaches the customer; what was sent never changes.
import "dotenv/config";
import { randomBytes, randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SiteCustomer } from "./customer-auth";
import { prisma, withDbContext } from "./db";
import { mallFiscalProblems, retryReceipt, runFiscal, storeFiscalProblems } from "./fiscal";
import { getCustomerOrder, placeOrder, quoteCart, startOrderPayment } from "./orders";
import { keyringFromEnv, sealSecret, secretAad } from "./payment-crypto";
import { paymeWebhook, prismaRepo } from "./payments";
import { moveStock } from "./stock";

process.env.PAYMENT_MASTER_KEYS = `t1:${randomBytes(32).toString("base64")}`;
process.env.PAYMENT_MASTER_KEY_ID = "t1";
process.env.BETTER_AUTH_SECRET ||= "test-secret-for-fiscal-db-test-0123456789";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 6);
const A = randomUUID();
const PAYME_SECRET = `payme-secret-${run}-xxxx`;
const CLICK_SECRET = `click-secret-${run}`;
const phone = `+99893${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`;
const asStore = { userId: null, storeIds: [A], isMallStaff: false };
let customer: SiteCustomer;
let fiscalVariant = "";
let plainVariant = "";

async function addKey(provider: "payme" | "click", secret: string, publicConfig: object) {
  const sealed = sealSecret(secret, secretAad(A, provider), keyringFromEnv());
  const { rows } = await owner.query(
    `INSERT INTO payment_credentials (store_id, provider, version, public_config, secret_ciphertext, fingerprint, master_key_id)
     VALUES ($1, $2, 0, $3, $4, 'вЂ¦test', $5) RETURNING id`,
    [A, provider, publicConfig, sealed.ciphertext, sealed.masterKeyId],
  );
  await owner.query("UPDATE payment_credentials SET tested_at = now() WHERE id = $1", [rows[0].id]);
  await owner.query("UPDATE payment_credentials SET status = 'active', activated_at = now() WHERE id = $1", [rows[0].id]);
}

async function product(fiscal: boolean): Promise<string> {
  const { rows } = await owner.query(
    `INSERT INTO products (store_id, name, price_uzs, status, mxik, package_code, vat_percent, updated_at) VALUES ($1, $2, 56000, 'published', $3, $4, $5, now()) RETURNING id`,
    [A, { uz: `Shim ${run}` }, fiscal ? "06203001001000000" : null, fiscal ? "1505467" : null, fiscal ? 12 : null],
  );
  return (await owner.query("SELECT id FROM product_variants WHERE product_id = $1", [rows[0].id])).rows[0].id;
}

const checkout = (variantId: string, provider: string, qty = 1) =>
  placeOrder(customer, [{ variantId, qty }], { name: "Vali", phone, fulfilment: "pickup", payMode: "online", provider });

beforeAll(async () => {
  await owner.connect();
  await owner.query(`INSERT INTO stores (id, slug, name, status, updated_at) VALUES ($1, $2, $3, 'published', now())`, [A, `fiscal-${run}`, { uz: `Chek ${run}` }]);
  await owner.query(`INSERT INTO store_permissions (store_id, requires_review, can_manage_payments, payments_enabled, updated_at) VALUES ($1, false, true, true, now())`, [A]);
  await addKey("payme", PAYME_SECRET, { merchantId: "b".repeat(24) });
  await addKey("click", CLICK_SECRET, { serviceId: "7702", merchantId: "11", merchantUserId: "22" });
  fiscalVariant = await product(true);
  plainVariant = await product(false);
  await withDbContext(asStore, (tx) => moveStock(tx, { storeId: A, variantId: fiscalVariant, kind: "receipt", qty: 10 }));
  const c = await owner.query("INSERT INTO customers (phone, consent_at) VALUES ($1, now()) RETURNING id", [phone]);
  customer = { id: c.rows[0].id, phone, name: null };
});

afterAll(async () => {
  for (const sql of [
    "DELETE FROM fiscal_receipts WHERE store_id = $1",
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
  await owner.query("DELETE FROM customers WHERE phone = $1", [phone]);
  await owner.end();
  await prisma.$disconnect();
});

describe("checkout", () => {
  it("goods without receipt data are sold online only after the store fills them in", async () => {
    const q = await quoteCart([{ variantId: plainVariant, qty: 1 }]);
    expect(q.ok && q.quote.fiscalOk).toBe(false);
    expect(await checkout(plainVariant, "payme")).toEqual({ ok: false, errors: { payMode: "fiscalMissing" } });
    const q2 = await quoteCart([{ variantId: fiscalVariant, qty: 1 }]);
    expect(q2.ok && q2.quote.fiscalOk).toBe(true);
  });
});

describe("Payme", () => {
  it("answers with a detail that adds up, and the paid order gets a receipt row", async () => {
    const placed = await checkout(fiscalVariant, "payme", 3);
    expect(placed.ok).toBe(true);
    const number = placed.ok ? placed.number : "";
    expect((await startOrderPayment(customer, number, "uz")).ok).toBe(true);
    const pay = (await owner.query("SELECT p.id, p.amount_uzs, p.receipt FROM payments p JOIN orders o ON o.id = p.order_id WHERE o.number = $1", [number])).rows[0];
    const detail = pay.receipt as { items: { price: number; count: number; code: string; package_code: string; vat_percent: number; discount?: number }[] };
    expect(detail.items[0]).toMatchObject({ code: "06203001001000000", package_code: "1505467", vat_percent: 12, count: 3 });
    expect(detail.items.reduce((s, i) => s + i.price * i.count - (i.discount ?? 0), 0)).toBe(pay.amount_uzs * 100);

    const auth = `Basic ${Buffer.from(`Paycom:${PAYME_SECRET}`).toString("base64")}`;
    const rpc = (method: string, params: object) => ({ jsonrpc: "2.0", id: 1, method, params });
    const amount = pay.amount_uzs * 100;
    const check = await paymeWebhook(A, auth, rpc("CheckPerformTransaction", { amount, account: { payment_id: pay.id } }));
    expect(check.result).toMatchObject({ allow: true, detail: { receipt_type: 0 } });
    expect((await paymeWebhook(A, auth, rpc("CreateTransaction", { id: `fx${run}`, time: Date.now(), amount, account: { payment_id: pay.id } }))).result).toBeTruthy();
    expect((await paymeWebhook(A, auth, rpc("PerformTransaction", { id: `fx${run}` }))).result).toMatchObject({ state: 2 });

    const r = (await owner.query("SELECT status, provider, total_tiyin FROM fiscal_receipts WHERE payment_id = $1", [pay.id])).rows;
    expect(r).toEqual([{ status: "provider", provider: "payme", total_tiyin: String(amount) }]);
  });
});

describe("Click worker", () => {
  let paymentId = "";
  let number = "";

  it("a paid Click order is queued; a failed send waits and is retried; the link reaches the customer", async () => {
    const placed = await checkout(fiscalVariant, "click", 2);
    number = placed.ok ? placed.number : "";
    expect((await startOrderPayment(customer, number, "ru")).ok).toBe(true);
    paymentId = (await owner.query("SELECT p.id FROM payments p JOIN orders o ON o.id = p.order_id WHERE o.number = $1", [number])).rows[0].id;
    // Pay it the way the Click webhook does (prepare + complete).
    await withDbContext(asStore, async (tx) => {
      const repo = prismaRepo(tx, A, "click");
      const p = (await repo.payment(paymentId))!;
      const signer = (await tx.paymentCredential.findFirst({ where: { storeId: A, provider: "click" }, select: { id: true } }))!;
      const t = await repo.createTxn(p, { providerTxnId: "998877", providerTime: null, createTime: BigInt(Date.now()), signerId: signer.id });
      await repo.performTxn(t, BigInt(Date.now()));
    });
    expect((await owner.query("SELECT status FROM fiscal_receipts WHERE payment_id = $1", [paymentId])).rows[0].status).toBe("queued");

    const calls: { url: string; init: RequestInit }[] = [];
    const down = async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response("busy", { status: 503 });
    };
    const now = new Date();
    expect(await runFiscal(now, down)).toEqual({ sent: 0, issued: 0, failed: 0 });
    let row = (await owner.query("SELECT status, attempts, last_error, next_attempt_at FROM fiscal_receipts WHERE payment_id = $1", [paymentId])).rows[0];
    expect(row).toMatchObject({ status: "queued", attempts: 1 });
    expect(row.last_error).toContain("503");
    expect(new Date(row.next_attempt_at).getTime()).toBeGreaterThan(now.getTime());
    // Not due yet: nothing is sent.
    expect(await runFiscal(now, down)).toEqual({ sent: 0, issued: 0, failed: 0 });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toMatch(/\/payment\/ofd_data\/submit_items$/);
    expect(String((calls[0]!.init.headers as Record<string, string>).Auth)).toMatch(/^22:[0-9a-f]{40}:\d{10}$/);
    const body = JSON.parse(String(calls[0]!.init.body));
    expect(body).toMatchObject({ service_id: 7702, payment_id: 998877, received_ecash: 112000 * 100 });

    const up = async (url: string) =>
      url.endsWith("submit_items") ? Response.json({ error_code: 0, error_note: "ok" }) : Response.json({ qrCodeURL: "https://ofd.soliq.uz/check?t=1&r=2" });
    expect(await runFiscal(new Date(now.getTime() + 2 * 60_000), up)).toEqual({ sent: 0, issued: 1, failed: 0 });
    row = (await owner.query("SELECT status, receipt_url FROM fiscal_receipts WHERE payment_id = $1", [paymentId])).rows[0];
    expect(row).toEqual({ status: "issued", receipt_url: "https://ofd.soliq.uz/check?t=1&r=2" });
    expect((await getCustomerOrder(customer, number))?.receiptUrl).toBe("https://ofd.soliq.uz/check?t=1&r=2");
  });

  it("what was sent never changes and receipts are not deleted", async () => {
    await expect(withDbContext(asStore, (tx) => tx.fiscalReceipt.updateMany({ where: { paymentId }, data: { totalTiyin: BigInt(1) } }))).rejects.toThrow();
    await expect(withDbContext(asStore, (tx) => tx.fiscalReceipt.updateMany({ where: { paymentId }, data: { status: "queued" } }))).rejects.toThrow();
    await expect(withDbContext(asStore, (tx) => tx.$executeRaw`DELETE FROM fiscal_receipts WHERE payment_id = ${paymentId}::uuid`)).rejects.toThrow();
  });

  it("gives up after the last try; the mall sees it and can send it again", async () => {
    const placed = await checkout(fiscalVariant, "click", 1);
    const n = placed.ok ? placed.number : "";
    expect((await startOrderPayment(customer, n, "uz")).ok).toBe(true);
    const pid = (await owner.query("SELECT p.id FROM payments p JOIN orders o ON o.id = p.order_id WHERE o.number = $1", [n])).rows[0].id;
    await withDbContext(asStore, async (tx) => {
      const repo = prismaRepo(tx, A, "click");
      const signer = (await tx.paymentCredential.findFirst({ where: { storeId: A, provider: "click" }, select: { id: true } }))!;
      const t = await repo.createTxn((await repo.payment(pid))!, { providerTxnId: "998878", providerTime: null, createTime: BigInt(Date.now()), signerId: signer.id });
      await repo.performTxn(t, BigInt(Date.now()));
    });
    await owner.query("UPDATE fiscal_receipts SET attempts = 7 WHERE payment_id = $1", [pid]);
    const r = await runFiscal(new Date(), async () => Response.json({ error_code: -5, error_note: "bad SPIC" }));
    expect(r.failed).toBe(1);
    const id = (await owner.query("SELECT id, status, last_error FROM fiscal_receipts WHERE payment_id = $1", [pid])).rows[0];
    expect(id.status).toBe("failed");
    expect(id.last_error).toContain("bad SPIC");

    expect(await mallFiscalProblems({ userId: "nobody", isSuperadmin: false })).toBeNull();
    const list = (await mallFiscalProblems({ userId: "nobody", isSuperadmin: true }))!;
    expect(list.some((x) => x.id === id.id)).toBe(true);
    expect((await storeFiscalProblems(A)).map((x) => x.id)).toContain(id.id);
    expect(await retryReceipt({ userId: "nobody", isSuperadmin: false }, id.id)).toBe(false);
    expect(await retryReceipt({ userId: "nobody", isSuperadmin: true }, id.id)).toBe(true);
    expect((await owner.query("SELECT status, attempts FROM fiscal_receipts WHERE id = $1", [id.id])).rows[0]).toEqual({ status: "queued", attempts: 0 });
  });
});
