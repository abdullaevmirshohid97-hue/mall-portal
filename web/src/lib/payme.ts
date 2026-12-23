// Payme Merchant API (JSON-RPC) for one store's merchant account (Stage 8 B).
// Protocol: developer.help.paycom.uz (RESEARCH 2.4, checked 2026-12-21).
// Pure: the database work goes through the PaymentRepo interface, so the same
// rules run in unit tests (in-memory repo) and in production (Prisma repo).
//
// Payme calls us; it never gets anything it can change except through these
// methods. Amounts are in tiyin. Every answer is HTTP 200 with result or error.

import { signerMayActOn, toTiyin } from "./payments";

/** 12 hours: an open transaction older than this is cancelled with reason 4. */
export const PAYME_TIMEOUT_MS = 43_200_000;

export type RepoPayment = {
  id: string;
  amountUzs: number;
  status: string;
  credentialId: string;
  expiresAt: Date;
  /** Fiscal receipt lines (Stage 11); null = none. */
  receipt: unknown | null;
};

export type RepoTxn = {
  id: string;
  seq: bigint;
  paymentId: string;
  providerTxnId: string;
  state: number;
  amountTiyin: bigint;
  providerTime: bigint | null;
  createTime: bigint;
  performTime: bigint;
  cancelTime: bigint;
  reason: number | null;
};

/** What the protocol needs from the database, for one store and provider. */
export interface PaymentRepo {
  payment(id: string): Promise<RepoPayment | null>;
  txnByProviderId(providerTxnId: string): Promise<RepoTxn | null>;
  liveTxnOf(paymentId: string): Promise<RepoTxn | null>;
  createTxn(p: RepoPayment, data: { providerTxnId: string; providerTime: bigint | null; createTime: bigint; signerId: string }): Promise<RepoTxn>;
  /** state 1 -> 2 and the payment becomes paid. */
  performTxn(t: RepoTxn, time: bigint): Promise<RepoTxn>;
  /** state 1 -> -1 (payment cancelled) or 2 -> -2 (payment refunded). */
  cancelTxn(t: RepoTxn, time: bigint, reason: number): Promise<RepoTxn>;
  /** False once the goods were handed over (orders, Stage 10). */
  canCancelPerformed(paymentId: string): Promise<boolean>;
  txnsBetween(from: bigint, to: bigint): Promise<RepoTxn[]>;
}

type Msg = { uz: string; ru: string; en: string };
export type PaymeError = { code: number; message: Msg; data?: string };
export type PaymeResponse = { jsonrpc: "2.0"; id: unknown; result?: unknown; error?: PaymeError };

const M = {
  amount: { uz: "Summa noto'g'ri", ru: "Неверная сумма", en: "Invalid amount" },
  notFound: { uz: "To'lov topilmadi", ru: "Платёж не найден", en: "Payment not found" },
  notOpen: { uz: "To'lov allaqachon yopilgan", ru: "Платёж уже закрыт", en: "Payment is closed" },
  busy: { uz: "To'lov boshqa tranzaksiyada", ru: "Платёж ожидает другую транзакцию", en: "Payment is being paid" },
  expired: { uz: "To'lov muddati tugagan", ru: "Срок оплаты истёк", en: "Payment expired" },
  txnNotFound: { uz: "Tranzaksiya topilmadi", ru: "Транзакция не найдена", en: "Transaction not found" },
  cannot: { uz: "Amalni bajarib bo'lmaydi", ru: "Невозможно выполнить операцию", en: "Unable to perform operation" },
  cannotCancel: { uz: "Buyurtma topshirilgan, bekor qilib bo'lmaydi", ru: "Заказ выполнен, отмена невозможна", en: "Order completed, cannot cancel" },
  auth: { uz: "Ruxsat yo'q", ru: "Недостаточно привилегий", en: "Insufficient privileges" },
  method: { uz: "Metod topilmadi", ru: "Метод не найден", en: "Method not found" },
  parse: { uz: "So'rov o'qilmadi", ru: "Ошибка разбора JSON", en: "Parse error" },
  request: { uz: "So'rov noto'g'ri", ru: "Неверный запрос", en: "Invalid request" },
  system: { uz: "Tizim xatosi", ru: "Системная ошибка", en: "System error" },
} satisfies Record<string, Msg>;

const err = (id: unknown, code: number, message: Msg, data?: string): PaymeResponse => ({ jsonrpc: "2.0", id, error: { code, message, ...(data ? { data } : {}) } });
const ok = (id: unknown, result: unknown): PaymeResponse => ({ jsonrpc: "2.0", id, result });

export const paymeParseError = (): PaymeResponse => err(null, -32700, M.parse);
export const paymeAuthError = (id: unknown): PaymeResponse => err(id, -32504, M.auth);
export const paymeSystemError = (id: unknown): PaymeResponse => err(id, -32400, M.system);

/** Basic auth header "Paycom:<key>": returns the key, or null when the header is not that shape. */
export function paymeKeyFromHeader(header: string | null): string | null {
  if (!header?.startsWith("Basic ")) return null;
  let decoded: string;
  try {
    decoded = Buffer.from(header.slice(6).trim(), "base64").toString("utf8");
  } catch {
    return null;
  }
  const i = decoded.indexOf(":");
  if (i < 0 || decoded.slice(0, i) !== "Paycom") return null;
  const key = decoded.slice(i + 1);
  return key.length > 0 && key.length <= 256 ? key : null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TXN_ID = /^[0-9a-zA-Z]{1,64}$/;

const isAmount = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;
const isTime = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;

function txnView(t: RepoTxn) {
  return { transaction: t.id, state: t.state, create_time: Number(t.createTime), perform_time: Number(t.performTime), cancel_time: Number(t.cancelTime), reason: t.reason };
}

/**
 * Handles one JSON-RPC request that has already passed the key check.
 * `signer` is the key whose password matched; `now` is injectable for tests.
 */
export async function handlePayme(body: unknown, repo: PaymentRepo, signer: { id: string; status: string }, now: () => number = Date.now): Promise<PaymeResponse> {
  if (typeof body !== "object" || body === null) return err(null, -32600, M.request);
  const { id, method, params } = body as { id?: unknown; method?: unknown; params?: unknown };
  if (typeof method !== "string" || typeof params !== "object" || params === null) return err(id ?? null, -32600, M.request);
  const p = params as Record<string, unknown>;

  /** The payment named in params.account, checked for what Check/Create need. */
  async function openPayment(amount: unknown): Promise<{ payment: RepoPayment } | { error: PaymeResponse }> {
    const account = p.account as { payment_id?: unknown } | undefined;
    const pid = account?.payment_id;
    if (typeof pid !== "string" || !UUID.test(pid)) return { error: err(id, -31050, M.notFound, "payment_id") };
    const payment = await repo.payment(pid);
    if (!payment || !signerMayActOn(signer, payment.credentialId)) return { error: err(id, -31050, M.notFound, "payment_id") };
    if (!isAmount(amount) || amount !== toTiyin(payment.amountUzs)) return { error: err(id, -31001, M.amount) };
    if (payment.status !== "created" && payment.status !== "pending") return { error: err(id, -31051, M.notOpen, "payment_id") };
    if (payment.expiresAt.getTime() < now()) return { error: err(id, -31053, M.expired, "payment_id") };
    return { payment };
  }

  /** A transaction this signer may touch, or a -31003. */
  async function knownTxn(): Promise<{ txn: RepoTxn } | { error: PaymeResponse }> {
    const tid = p.id;
    if (typeof tid !== "string" || !TXN_ID.test(tid)) return { error: err(id, -31003, M.txnNotFound) };
    const txn = await repo.txnByProviderId(tid);
    if (!txn) return { error: err(id, -31003, M.txnNotFound) };
    const payment = await repo.payment(txn.paymentId);
    if (!payment || !signerMayActOn(signer, payment.credentialId)) return { error: err(id, -31003, M.txnNotFound) };
    return { txn };
  }

  switch (method) {
    case "CheckPerformTransaction": {
      const r = await openPayment(p.amount);
      if ("error" in r) return r.error;
      const live = await repo.liveTxnOf(r.payment.id);
      if (live) return err(id, -31052, M.busy, "payment_id");
      return ok(id, r.payment.receipt ? { allow: true, detail: r.payment.receipt } : { allow: true });
    }

    case "CreateTransaction": {
      const tid = p.id;
      if (typeof tid !== "string" || !TXN_ID.test(tid) || !isTime(p.time)) return err(id, -32600, M.request);
      const existing = await repo.txnByProviderId(tid);
      if (existing) {
        const payment = await repo.payment(existing.paymentId);
        if (!payment || !signerMayActOn(signer, payment.credentialId)) return err(id, -31008, M.cannot);
        if (existing.state !== 1) return err(id, -31008, M.cannot);
        if (now() - Number(existing.createTime) > PAYME_TIMEOUT_MS) {
          await repo.cancelTxn(existing, BigInt(now()), 4);
          return err(id, -31008, M.cannot);
        }
        return ok(id, { create_time: Number(existing.createTime), transaction: existing.id, state: existing.state });
      }
      const r = await openPayment(p.amount);
      if ("error" in r) return r.error;
      const live = await repo.liveTxnOf(r.payment.id);
      if (live) return err(id, -31052, M.busy, "payment_id");
      const t = await repo.createTxn(r.payment, { providerTxnId: tid, providerTime: BigInt(p.time), createTime: BigInt(now()), signerId: signer.id });
      return ok(id, { create_time: Number(t.createTime), transaction: t.id, state: t.state });
    }

    case "PerformTransaction": {
      const r = await knownTxn();
      if ("error" in r) return r.error;
      let t = r.txn;
      if (t.state === 1) {
        if (now() - Number(t.createTime) > PAYME_TIMEOUT_MS) {
          await repo.cancelTxn(t, BigInt(now()), 4);
          return err(id, -31008, M.cannot);
        }
        t = await repo.performTxn(t, BigInt(now()));
      }
      if (t.state !== 2) return err(id, -31008, M.cannot);
      return ok(id, { transaction: t.id, perform_time: Number(t.performTime), state: t.state });
    }

    case "CancelTransaction": {
      const r = await knownTxn();
      if ("error" in r) return r.error;
      const reason = typeof p.reason === "number" && Number.isInteger(p.reason) ? p.reason : 10;
      let t = r.txn;
      if (t.state === 1) t = await repo.cancelTxn(t, BigInt(now()), reason);
      else if (t.state === 2) {
        if (!(await repo.canCancelPerformed(t.paymentId))) return err(id, -31007, M.cannotCancel);
        t = await repo.cancelTxn(t, BigInt(now()), reason);
      }
      return ok(id, { transaction: t.id, cancel_time: Number(t.cancelTime), state: t.state });
    }

    case "CheckTransaction": {
      const r = await knownTxn();
      if ("error" in r) return r.error;
      return ok(id, txnView(r.txn));
    }

    case "GetStatement": {
      if (!isTime(p.from) || !isTime(p.to) || p.to < p.from) return err(id, -32600, M.request);
      const list = await repo.txnsBetween(BigInt(p.from), BigInt(p.to));
      return ok(id, {
        transactions: list.map((t) => ({
          id: t.providerTxnId,
          time: t.providerTime === null ? Number(t.createTime) : Number(t.providerTime),
          amount: Number(t.amountTiyin),
          account: { payment_id: t.paymentId },
          ...txnView(t),
          receivers: null,
        })),
      });
    }

    // Keys change only in the cabinet, with a new version and 2FA (F31).
    case "ChangePassword":
      return err(id, -32504, M.auth);

    default:
      return err(id, -32601, M.method, method.slice(0, 40));
  }
}
