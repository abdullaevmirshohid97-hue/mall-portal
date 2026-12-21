// Click SHOP API rules (Stage 8 C) with an in-memory store.
// What these tests protect: the signature formula, the amount check, Prepare and
// Complete in order, no double payment, and Click's error codes.
import { describe, expect, it } from "vitest";
import { clickSign, clickSignValid, clickWellFormed, handleClick } from "./click";
import type { PaymentRepo, RepoPayment, RepoTxn } from "./payme";

const PID = "11111111-1111-4111-8111-111111111111";
const KEY = { id: "key-1", status: "pending" };
const SECRET = "click-secret";

function memRepo() {
  const payments = new Map<string, RepoPayment>([[PID, { id: PID, amountUzs: 1000, status: "created", credentialId: KEY.id, expiresAt: new Date(Date.now() + 3_600_000), receipt: null }]]);
  const txns: RepoTxn[] = [];
  let seq = BigInt(100);
  const repo: PaymentRepo = {
    payment: async (id) => payments.get(id) ?? null,
    txnByProviderId: async (id) => txns.find((t) => t.providerTxnId === id) ?? null,
    liveTxnOf: async (pid) => txns.find((t) => t.paymentId === pid && (t.state === 1 || t.state === 2)) ?? null,
    createTxn: async (p, d) => {
      const t: RepoTxn = { id: `t${seq}`, seq: ++seq, paymentId: p.id, providerTxnId: d.providerTxnId, state: 1, amountTiyin: BigInt(100000), providerTime: null, createTime: d.createTime, performTime: BigInt(0), cancelTime: BigInt(0), reason: null };
      txns.push(t);
      payments.get(p.id)!.status = "pending";
      return t;
    },
    performTxn: async (t, time) => {
      t.state = 2;
      t.performTime = time;
      payments.get(t.paymentId)!.status = "paid";
      return t;
    },
    cancelTxn: async (t, time, reason) => {
      t.state = t.state === 2 ? -2 : -1;
      t.cancelTime = time;
      t.reason = reason;
      return t;
    },
    canCancelPerformed: async () => true,
    txnsBetween: async () => txns,
  };
  return { repo, payments, txns };
}

function req(action: "0" | "1", over: Record<string, string> = {}) {
  const p: Record<string, string> = {
    click_trans_id: "5001",
    service_id: "77",
    click_paydoc_id: "9",
    merchant_trans_id: PID,
    amount: "1000.00",
    action,
    error: "0",
    error_note: "Success",
    sign_time: "2026-12-21 10:00:00",
    ...over,
  };
  p.sign_string = clickSign(p, SECRET);
  return p;
}

describe("Click signature", () => {
  it("md5 of the documented fields; Complete adds merchant_prepare_id", () => {
    const p = req("0");
    expect(clickSign(p, SECRET)).toMatch(/^[0-9a-f]{32}$/);
    expect(clickSignValid(p, SECRET)).toBe(true);
    expect(clickSignValid(p, "other")).toBe(false);
    expect(clickSignValid({ ...p, amount: "1.00" }, SECRET)).toBe(false);
    const c = req("1", { merchant_prepare_id: "101" });
    expect(clickSignValid({ ...c, merchant_prepare_id: "102" }, SECRET)).toBe(false);
  });
  it("a request without the required fields is not even checked", () => {
    expect(clickWellFormed(req("0"))).toBe(true);
    expect(clickWellFormed({ ...req("0"), click_trans_id: "abc" })).toBe(false);
    const { sign_string: _drop, ...noSign } = req("0");
    void _drop;
    expect(clickWellFormed(noSign)).toBe(false);
  });
});

describe("Click Prepare and Complete", () => {
  it("prepare -> complete pays the payment once", async () => {
    const { repo, payments } = memRepo();
    const prep = await handleClick(req("0"), repo, KEY);
    expect(prep).toMatchObject({ error: 0, merchant_prepare_id: "101" });
    const done = await handleClick(req("1", { merchant_prepare_id: "101" }), repo, KEY);
    expect(done).toMatchObject({ error: 0, merchant_confirm_id: "101" });
    expect(payments.get(PID)!.status).toBe("paid");
    expect((await handleClick(req("1", { merchant_prepare_id: "101" }), repo, KEY)).error).toBe(-4);
    expect((await handleClick(req("0", { click_trans_id: "5002" }), repo, KEY)).error).toBe(-4);
  });

  it("the same Prepare again answers the same prepare id", async () => {
    const { repo, txns } = memRepo();
    await handleClick(req("0"), repo, KEY);
    expect(await handleClick(req("0"), repo, KEY)).toMatchObject({ error: 0, merchant_prepare_id: "101" });
    expect(txns).toHaveLength(1);
  });

  it("a new Prepare closes an abandoned one", async () => {
    const { repo, txns } = memRepo();
    await handleClick(req("0"), repo, KEY);
    expect(await handleClick(req("0", { click_trans_id: "5002" }), repo, KEY)).toMatchObject({ error: 0, merchant_prepare_id: "102" });
    expect(txns.map((t) => t.state)).toEqual([-1, 1]);
  });

  it("wrong amount -2, unknown payment -5, wrong prepare id -6, unknown action -3", async () => {
    const { repo } = memRepo();
    expect((await handleClick(req("0", { amount: "999.00" }), repo, KEY)).error).toBe(-2);
    expect((await handleClick(req("0", { merchant_trans_id: "22222222-2222-4222-8222-222222222222" }), repo, KEY)).error).toBe(-5);
    await handleClick(req("0"), repo, KEY);
    expect((await handleClick(req("1", { merchant_prepare_id: "999" }), repo, KEY)).error).toBe(-6);
    expect((await handleClick({ ...req("0"), action: "2" }, repo, KEY)).error).toBe(-3);
  });

  it("Complete with Click's own error (money not taken) cancels our side: -9", async () => {
    const { repo, txns, payments } = memRepo();
    await handleClick(req("0"), repo, KEY);
    expect((await handleClick(req("1", { merchant_prepare_id: "101", error: "-5017" }), repo, KEY)).error).toBe(-9);
    expect(txns[0].state).toBe(-1);
    expect(payments.get(PID)!.status).not.toBe("paid");
  });

  it("another store's pending key cannot act on this payment", async () => {
    const { repo } = memRepo();
    expect((await handleClick(req("0"), repo, { id: "key-x", status: "pending" })).error).toBe(-5);
  });
});
