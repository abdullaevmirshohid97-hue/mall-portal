// Integration tests for payment connections (Stage 8; F22, F31) against the
// local Postgres. Run with: npm run test:db
// What they protect:
//   * a store sees and writes only its own keys and payments (RLS);
//   * the database refuses: activating an untested key, changing a stored secret,
//     two active keys, deleting history, an order payment while payments are off,
//     a second open transaction for one payment;
//   * a Payme and a Click payment go through the real webhook code end to end,
//     mark the key as tested, and a wrong or revoked key is refused.
import "dotenv/config";
import { randomBytes, randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { clickSign } from "@/lib/click";
import { prisma, withDbContext } from "./db";
import { keyringFromEnv, sealSecret, secretAad } from "./payment-crypto";
import { clickWebhook, paymeWebhook, reconcilePayments } from "./payments";

process.env.PAYMENT_MASTER_KEYS = `t1:${randomBytes(32).toString("base64")}`;
process.env.PAYMENT_MASTER_KEY_ID = "t1";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 6);
const A = randomUUID();
const B = randomUUID();
const PAYME_SECRET = `payme-secret-${run}-xxxx`;
const CLICK_SECRET = `click-secret-${run}`;
const SERVICE_ID = "7701";
const asStore = (id: string) => ({ userId: null, storeIds: [id], isMallStaff: false });
const basic = (key: string) => `Basic ${Buffer.from(`Paycom:${key}`).toString("base64")}`;
const rpc = (method: string, params: Record<string, unknown>) => ({ jsonrpc: "2.0", id: 1, method, params });

let paymeKey = "";
let clickKey = "";

async function addKey(storeId: string, provider: "payme" | "click", secret: string, publicConfig: object): Promise<string> {
  const sealed = sealSecret(secret, secretAad(storeId, provider), keyringFromEnv());
  const { rows } = await owner.query(
    `INSERT INTO payment_credentials (store_id, provider, version, public_config, secret_ciphertext, fingerprint, master_key_id)
     VALUES ($1, $2, 0, $3, $4, '…test', $5) RETURNING id`,
    [storeId, provider, publicConfig, sealed.ciphertext, sealed.masterKeyId],
  );
  return rows[0].id;
}

async function testPayment(storeId: string, provider: "payme" | "click", credentialId: string): Promise<string> {
  const p = await withDbContext(asStore(storeId), (tx) =>
    tx.payment.create({
      data: { storeId, provider, credentialId, purpose: "test", amountUzs: 1000, expiresAt: new Date(Date.now() + 30 * 60_000) },
      select: { id: true },
    }),
  );
  return p.id;
}

beforeAll(async () => {
  await owner.connect();
  await owner.query(`INSERT INTO stores (id, slug, name, status, updated_at) VALUES ($1, $2, $3, 'published', now()), ($4, $5, $3, 'published', now())`, [
    A,
    `pay-a-${run}`,
    { uz: `To'lov ${run}` },
    B,
    `pay-b-${run}`,
  ]);
  await owner.query(`INSERT INTO store_permissions (store_id, can_manage_payments, updated_at) VALUES ($1, true, now()), ($2, true, now())`, [A, B]);
  paymeKey = await addKey(A, "payme", PAYME_SECRET, { merchantId: "a".repeat(24) });
  clickKey = await addKey(A, "click", CLICK_SECRET, { serviceId: SERVICE_ID, merchantId: "11", merchantUserId: "22" });
});

afterAll(async () => {
  // The app role may not delete payment history; the owner cleans up the test rows.
  for (const t of ["payment_transactions", "payments", "payment_credential_events", "payment_credentials"]) {
    await owner.query(`DELETE FROM ${t} WHERE store_id = ANY($1::uuid[])`, [[A, B]]);
  }
  await owner.query("DELETE FROM audit_log WHERE store_id = ANY($1::uuid[])", [[A, B]]).catch(() => undefined);
  await owner.query("DELETE FROM stores WHERE id = ANY($1::uuid[])", [[A, B]]);
  await owner.end();
  await prisma.$disconnect();
});

describe("isolation and database rules", () => {
  it("another store neither sees nor writes this store's keys", async () => {
    expect(await withDbContext(asStore(B), (tx) => tx.paymentCredential.count({ where: { storeId: A } }))).toBe(0);
    expect(await withDbContext(asStore(A), (tx) => tx.paymentCredential.count())).toBe(2);
    await expect(
      withDbContext(asStore(B), (tx) =>
        tx.paymentCredential.create({ data: { storeId: A, provider: "payme", version: 0, secretCiphertext: "x", fingerprint: "x", masterKeyId: "t1" } }),
      ),
    ).rejects.toThrow();
    // A payment of store B cannot use store A's key.
    await expect(testPayment(B, "payme", paymeKey)).rejects.toThrow();
  });

  it("versions are numbered by the database; an untested key cannot be activated; a secret never changes", async () => {
    const { rows } = await owner.query("SELECT version FROM payment_credentials WHERE id = $1", [paymeKey]);
    expect(rows[0].version).toBe(1);
    await expect(withDbContext(asStore(A), (tx) => tx.paymentCredential.update({ where: { id: paymeKey }, data: { status: "active" } }))).rejects.toThrow();
    await expect(withDbContext(asStore(A), (tx) => tx.paymentCredential.update({ where: { id: paymeKey }, data: { secretCiphertext: "other" } }))).rejects.toThrow();
  });

  it("the app role cannot delete keys or rewrite their history", async () => {
    await expect(withDbContext(asStore(A), (tx) => tx.$executeRaw`DELETE FROM payment_credentials WHERE id = ${paymeKey}::uuid`)).rejects.toThrow();
    await owner.query("INSERT INTO payment_credential_events (credential_id, store_id, event) VALUES ($1, $2, 'created')", [paymeKey, A]);
    await expect(withDbContext(asStore(A), (tx) => tx.paymentCredentialEvent.updateMany({ where: { credentialId: paymeKey }, data: { reason: "x" } }))).rejects.toThrow();
  });

  it("an order payment needs an active key and the mall's switch", async () => {
    const order = () =>
      withDbContext(asStore(A), (tx) =>
        tx.payment.create({
          data: { storeId: A, provider: "payme", credentialId: paymeKey, purpose: "order", amountUzs: 5000, expiresAt: new Date(Date.now() + 60_000) },
        }),
      );
    await expect(order()).rejects.toThrow(); // key only pending, switch off
  });

  it("a test payment is not linked to an order; amounts stay inside the limits", async () => {
    await expect(
      withDbContext(asStore(A), (tx) =>
        tx.payment.create({ data: { storeId: A, provider: "payme", credentialId: paymeKey, purpose: "test", amountUzs: 10, expiresAt: new Date(Date.now() + 60_000) } }),
      ),
    ).rejects.toThrow();
  });
});

describe("Payme webhook end to end", () => {
  let pid = "";

  it("a wrong key is refused with -32504", async () => {
    pid = await testPayment(A, "payme", paymeKey);
    const r = await paymeWebhook(A, basic("not-the-key"), rpc("CheckPerformTransaction", { amount: 100000, account: { payment_id: pid } }));
    expect(r.error?.code).toBe(-32504);
    // The right key for another store's URL is refused too.
    expect((await paymeWebhook(B, basic(PAYME_SECRET), rpc("CheckPerformTransaction", { amount: 100000, account: { payment_id: pid } }))).error?.code).toBe(-32504);
  });

  it("check -> create -> perform pays once and marks the key as tested", async () => {
    const auth = basic(PAYME_SECRET);
    expect((await paymeWebhook(A, auth, rpc("CheckPerformTransaction", { amount: 100000, account: { payment_id: pid } }))).result).toMatchObject({ allow: true });
    const created = await paymeWebhook(A, auth, rpc("CreateTransaction", { id: `pm${run}`, time: Date.now(), amount: 100000, account: { payment_id: pid } }));
    expect(created).toMatchObject({ result: { state: 1 } });
    // A second Payme transaction for the same open payment is refused.
    const second = await paymeWebhook(A, auth, rpc("CreateTransaction", { id: `pmb${run}`, time: Date.now(), amount: 100000, account: { payment_id: pid } }));
    expect(second.error?.code).toBe(-31052);
    // Two performs at once (a provider retry): both answer "performed", paid once (S18 review).
    const performs = await Promise.all([1, 2].map(() => paymeWebhook(A, auth, rpc("PerformTransaction", { id: `pm${run}` }))));
    for (const r of performs) expect(r.result).toMatchObject({ state: 2 });

    const { rows } = await owner.query("SELECT status FROM payments WHERE id = $1", [pid]);
    expect(rows[0].status).toBe("paid");
    const key = await owner.query("SELECT tested_at FROM payment_credentials WHERE id = $1", [paymeKey]);
    expect(key.rows[0].tested_at).not.toBeNull();
    const ev = await owner.query("SELECT count(*)::int AS n FROM payment_credential_events WHERE credential_id = $1 AND event = 'tested'", [paymeKey]);
    expect(ev.rows[0].n).toBe(1);
  });

  it("the database keeps one open or performed transaction per payment", async () => {
    await expect(
      owner.query(
        `INSERT INTO payment_transactions (payment_id, store_id, provider, credential_id, provider_txn_id, state, amount_tiyin, create_time)
         VALUES ($1, $2, 'payme', $3, $4, 1, 100000, 1)`,
        [pid, A, paymeKey, `dup-${run}`],
      ),
    ).rejects.toThrow();
  });

  it("a tested key can be activated once; a revoked key stops answering", async () => {
    await withDbContext(asStore(A), (tx) => tx.paymentCredential.update({ where: { id: paymeKey }, data: { status: "active", activatedAt: new Date() } }));
    // Two active keys for one provider are refused.
    const second = await addKey(A, "payme", `${PAYME_SECRET}-2`, { merchantId: "b".repeat(24) });
    await owner.query("UPDATE payment_credentials SET tested_at = now() WHERE id = $1", [second]);
    await expect(withDbContext(asStore(A), (tx) => tx.paymentCredential.update({ where: { id: second }, data: { status: "active" } }))).rejects.toThrow();
    // Status only moves forward.
    await expect(withDbContext(asStore(A), (tx) => tx.paymentCredential.update({ where: { id: paymeKey }, data: { status: "pending" } }))).rejects.toThrow();

    await withDbContext(asStore(A), (tx) =>
      tx.paymentCredential.updateMany({ where: { storeId: A, provider: "payme" }, data: { status: "revoked", revokedAt: new Date(), revokeReason: "test" } }),
    );
    const r = await paymeWebhook(A, basic(PAYME_SECRET), rpc("CheckTransaction", { id: `pm${run}` }));
    expect(r.error?.code).toBe(-32504);
  });
});

describe("Click webhook end to end", () => {
  const sign = (p: Record<string, string>, secret = CLICK_SECRET) => ({ ...p, sign_string: clickSign(p, secret) });

  it("prepare -> complete pays the payment; a bad signature or another service is refused", async () => {
    const pid = await testPayment(A, "click", clickKey);
    const base = { click_trans_id: `9${Date.now() % 1_000_000}`, service_id: SERVICE_ID, click_paydoc_id: "1", merchant_trans_id: pid, amount: "1000.00", error: "0", error_note: "Success", sign_time: "2026-12-21 10:00:00" };

    expect((await clickWebhook(A, sign({ ...base, action: "0" }, "wrong"))).error).toBe(-1);
    expect((await clickWebhook(A, sign({ ...base, service_id: "9999", action: "0" }))).error).toBe(-8);

    const prep = await clickWebhook(A, sign({ ...base, action: "0" }));
    expect(prep.error).toBe(0);
    const prepareId = String(prep.merchant_prepare_id);
    const done = await clickWebhook(A, sign({ ...base, action: "1", merchant_prepare_id: prepareId }));
    expect(done).toMatchObject({ error: 0, merchant_confirm_id: prepareId });
    expect((await clickWebhook(A, sign({ ...base, action: "1", merchant_prepare_id: prepareId }))).error).toBe(-4);

    const { rows } = await owner.query("SELECT status FROM payments WHERE id = $1", [pid]);
    expect(rows[0].status).toBe("paid");
    const key = await owner.query("SELECT tested_at FROM payment_credentials WHERE id = $1", [clickKey]);
    expect(key.rows[0].tested_at).not.toBeNull();
  });
});

describe("reconciliation", () => {
  it("closes an unpaid payment after it expires; a paid one is untouched", async () => {
    const { rows } = await owner.query(
      `INSERT INTO payments (store_id, provider, credential_id, purpose, amount_uzs, expires_at, updated_at)
       VALUES ($1, 'click', $2, 'test', 1000, now() - interval '1 minute', now()) RETURNING id`,
      [A, clickKey],
    );
    const r = await reconcilePayments();
    expect(r.expired).toBeGreaterThanOrEqual(1);
    const after = await owner.query("SELECT id, status FROM payments WHERE store_id = $1 ORDER BY created_at", [A]);
    expect(after.rows.find((p) => p.id === rows[0].id)?.status).toBe("cancelled");
    expect(after.rows.filter((p) => p.status === "paid")).toHaveLength(2);
  });
});
