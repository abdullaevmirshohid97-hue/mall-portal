// Payme Merchant API rules (Stage 8 B) with an in-memory store.
// What these tests protect:
//   * money moves only for the right payment, amount and key;
//   * repeating any call never charges twice (Payme retries a lot);
//   * an open transaction expires after 12 hours; a delivered order cannot be cancelled;
//   * the error codes are the ones Payme expects.
import { describe, expect, it } from "vitest";
import { PAYME_TIMEOUT_MS, handlePayme, paymeKeyFromHeader, type PaymentRepo, type RepoPayment, type RepoTxn } from "./payme";

const PID = "11111111-1111-4111-8111-111111111111";
const KEY = { id: "key-1", status: "pending" };

function memRepo(over: Partial<RepoPayment> = {}) {
  const payments = new Map<string, RepoPayment>([[PID, { id: PID, amountUzs: 1000, status: "created", credentialId: KEY.id, expiresAt: new Date(Date.now() + 3_600_000), receipt: null, ...over }]]);
  const txns: RepoTxn[] = [];
  let seq = BigInt(0);
  let delivered = false;
  const repo: PaymentRepo = {
    async payment(id) {
      return payments.get(id) ?? null;
    },
    async txnByProviderId(id) {
      return txns.find((t) => t.providerTxnId === id) ?? null;
    },
    async liveTxnOf(pid) {
      return txns.find((t) => t.paymentId === pid && (t.state === 1 || t.state === 2)) ?? null;
    },
    async createTxn(p, d) {
      if (txns.some((t) => t.paymentId === p.id && (t.state === 1 || t.state === 2))) throw new Error("unique violation");
      const t: RepoTxn = { id: `t${++seq}`, seq, paymentId: p.id, providerTxnId: d.providerTxnId, state: 1, amountTiyin: BigInt(p.amountUzs * 100), providerTime: d.providerTime, createTime: d.createTime, performTime: BigInt(0), cancelTime: BigInt(0), reason: null };
      txns.push(t);
      payments.get(p.id)!.status = "pending";
      return t;
    },
    async performTxn(t, time) {
      t.state = 2;
      t.performTime = time;
      payments.get(t.paymentId)!.status = "paid";
      return t;
    },
    async cancelTxn(t, time, reason) {
      const performed = t.state === 2;
      t.state = performed ? -2 : -1;
      t.cancelTime = time;
      t.reason = reason;
      payments.get(t.paymentId)!.status = performed ? "refunded" : "created";
      return t;
    },
    async canCancelPerformed() {
      return !delivered;
    },
    async txnsBetween(from, to) {
      return txns.filter((t) => t.createTime >= from && t.createTime <= to);
    },
  };
  return { repo, payments, txns, deliver: () => (delivered = true) };
}

const call = (method: string, params: Record<string, unknown>) => ({ jsonrpc: "2.0", id: 7, method, params });
const account = { payment_id: PID };

describe("Payme: the normal payment", () => {
  it("check -> create -> perform -> check", async () => {
    const { repo, payments } = memRepo();
    expect(await handlePayme(call("CheckPerformTransaction", { amount: 100000, account }), repo, KEY)).toMatchObject({ result: { allow: true } });
    const created = await handlePayme(call("CreateTransaction", { id: "pm1", time: 1, amount: 100000, account }), repo, KEY);
    expect(created.result).toMatchObject({ state: 1 });
    const done = await handlePayme(call("PerformTransaction", { id: "pm1" }), repo, KEY);
    expect(done.result).toMatchObject({ state: 2 });
    expect(payments.get(PID)!.status).toBe("paid");
    expect((await handlePayme(call("CheckTransaction", { id: "pm1" }), repo, KEY)).result).toMatchObject({ state: 2, reason: null });
  });

  it("sends the fiscal receipt lines with the check when the payment has them", async () => {
    const receipt = { receipt_type: 0, items: [{ title: "Ko'ylak", price: 100000, count: 1, code: "06109001001000000", package_code: "1", vat_percent: 12 }] };
    const { repo } = memRepo({ receipt });
    expect((await handlePayme(call("CheckPerformTransaction", { amount: 100000, account }), repo, KEY)).result).toEqual({ allow: true, detail: receipt });
  });
});

describe("Payme: never twice", () => {
  it("the same CreateTransaction again returns the same transaction", async () => {
    const { repo, txns } = memRepo();
    const a = await handlePayme(call("CreateTransaction", { id: "pm1", time: 1, amount: 100000, account }), repo, KEY);
    const b = await handlePayme(call("CreateTransaction", { id: "pm1", time: 1, amount: 100000, account }), repo, KEY);
    expect(b.result).toEqual(a.result);
    expect(txns).toHaveLength(1);
  });

  it("a second transaction for an open payment is refused (-31052)", async () => {
    const { repo } = memRepo();
    await handlePayme(call("CreateTransaction", { id: "pm1", time: 1, amount: 100000, account }), repo, KEY);
    expect((await handlePayme(call("CreateTransaction", { id: "pm2", time: 2, amount: 100000, account }), repo, KEY)).error?.code).toBe(-31052);
  });

  it("PerformTransaction twice keeps one perform time; a paid payment cannot be paid again", async () => {
    const { repo } = memRepo();
    await handlePayme(call("CreateTransaction", { id: "pm1", time: 1, amount: 100000, account }), repo, KEY);
    const first = await handlePayme(call("PerformTransaction", { id: "pm1" }), repo, KEY);
    const again = await handlePayme(call("PerformTransaction", { id: "pm1" }), repo, KEY);
    expect(again.result).toEqual(first.result);
    expect((await handlePayme(call("CheckPerformTransaction", { amount: 100000, account }), repo, KEY)).error?.code).toBe(-31051);
  });
});

describe("Payme: wrong input", () => {
  it("wrong amount -> -31001; unknown payment -> -31050; expired -> -31053", async () => {
    const { repo } = memRepo();
    expect((await handlePayme(call("CheckPerformTransaction", { amount: 99999, account }), repo, KEY)).error?.code).toBe(-31001);
    expect((await handlePayme(call("CheckPerformTransaction", { amount: 100000, account: { payment_id: "22222222-2222-4222-8222-222222222222" } }), repo, KEY)).error).toMatchObject({ code: -31050, data: "payment_id" });
    expect((await handlePayme(call("CheckPerformTransaction", { amount: 100000, account: { payment_id: "x" } }), repo, KEY)).error?.code).toBe(-31050);
    const old = memRepo({ expiresAt: new Date(Date.now() - 1000) });
    expect((await handlePayme(call("CheckPerformTransaction", { amount: 100000, account }), old.repo, KEY)).error?.code).toBe(-31053);
  });

  it("another pending key cannot touch this payment; the active key can (after a rotation)", async () => {
    const { repo } = memRepo();
    expect((await handlePayme(call("CheckPerformTransaction", { amount: 100000, account }), repo, { id: "key-2", status: "pending" })).error?.code).toBe(-31050);
    expect((await handlePayme(call("CheckPerformTransaction", { amount: 100000, account }), repo, { id: "key-2", status: "active" })).result).toEqual({ allow: true });
  });

  it("unknown transaction -> -31003; unknown method -> -32601; ChangePassword is refused", async () => {
    const { repo } = memRepo();
    expect((await handlePayme(call("PerformTransaction", { id: "nope" }), repo, KEY)).error?.code).toBe(-31003);
    expect((await handlePayme(call("Hack", {}), repo, KEY)).error?.code).toBe(-32601);
    expect((await handlePayme(call("ChangePassword", { password: "x" }), repo, KEY)).error?.code).toBe(-32504);
    expect((await handlePayme({ id: 1 }, repo, KEY)).error?.code).toBe(-32600);
  });
});

describe("Payme: cancel and timeout", () => {
  it("cancel before perform -> state -1, the payment can be tried again", async () => {
    const { repo, payments } = memRepo();
    await handlePayme(call("CreateTransaction", { id: "pm1", time: 1, amount: 100000, account }), repo, KEY);
    expect((await handlePayme(call("CancelTransaction", { id: "pm1", reason: 3 }), repo, KEY)).result).toMatchObject({ state: -1 });
    expect(payments.get(PID)!.status).toBe("created");
    expect((await handlePayme(call("CreateTransaction", { id: "pm2", time: 2, amount: 100000, account }), repo, KEY)).result).toMatchObject({ state: 1 });
  });

  it("cancel after perform -> -2 (refund); after hand-over -> -31007", async () => {
    const r = memRepo();
    await handlePayme(call("CreateTransaction", { id: "pm1", time: 1, amount: 100000, account }), r.repo, KEY);
    await handlePayme(call("PerformTransaction", { id: "pm1" }), r.repo, KEY);
    r.deliver();
    expect((await handlePayme(call("CancelTransaction", { id: "pm1", reason: 5 }), r.repo, KEY)).error?.code).toBe(-31007);
    const s = memRepo();
    await handlePayme(call("CreateTransaction", { id: "pm1", time: 1, amount: 100000, account }), s.repo, KEY);
    await handlePayme(call("PerformTransaction", { id: "pm1" }), s.repo, KEY);
    expect((await handlePayme(call("CancelTransaction", { id: "pm1", reason: 5 }), s.repo, KEY)).result).toMatchObject({ state: -2 });
    expect(s.payments.get(PID)!.status).toBe("refunded");
  });

  it("an open transaction older than 12 hours is cancelled with reason 4 instead of performed", async () => {
    const { repo, txns } = memRepo();
    const t0 = Date.now();
    await handlePayme(call("CreateTransaction", { id: "pm1", time: 1, amount: 100000, account }), repo, KEY, () => t0);
    const late = () => t0 + PAYME_TIMEOUT_MS + 1;
    expect((await handlePayme(call("PerformTransaction", { id: "pm1" }), repo, KEY, late)).error?.code).toBe(-31008);
    expect(txns[0]).toMatchObject({ state: -1, reason: 4 });
  });

  it("GetStatement lists the transactions of the period", async () => {
    const { repo } = memRepo();
    await handlePayme(call("CreateTransaction", { id: "pm1", time: 5, amount: 100000, account }), repo, KEY, () => 1000);
    const r = await handlePayme(call("GetStatement", { from: 1, to: 2000 }), repo, KEY);
    expect((r.result as { transactions: unknown[] }).transactions).toEqual([expect.objectContaining({ id: "pm1", time: 5, amount: 100000, account, state: 1 })]);
  });
});

describe("paymeKeyFromHeader", () => {
  it("reads 'Basic base64(Paycom:<key>)' and nothing else", () => {
    const h = (s: string) => `Basic ${Buffer.from(s).toString("base64")}`;
    expect(paymeKeyFromHeader(h("Paycom:secret-key"))).toBe("secret-key");
    expect(paymeKeyFromHeader(h("Paycom:a:b"))).toBe("a:b");
    expect(paymeKeyFromHeader(h("Other:secret"))).toBeNull();
    expect(paymeKeyFromHeader(h("Paycom:"))).toBeNull();
    expect(paymeKeyFromHeader("Bearer x")).toBeNull();
    expect(paymeKeyFromHeader(null)).toBeNull();
  });
});
