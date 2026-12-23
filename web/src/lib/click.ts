// Click SHOP API (Prepare / Complete) for one store's merchant account (Stage 8 C).
// The official page could not be read by our fetch (it renders in JavaScript);
// the protocol below is the one used by public integrations and is checked again
// in Click's sandbox before launch (RESEARCH 2.4). Pure, like payme.ts.

import { createHash, timingSafeEqual } from "node:crypto";
import { toTiyin } from "./payments";
import { signerMayActOn } from "./payments";
import type { PaymentRepo, RepoTxn } from "./payme";

export type ClickParams = Record<string, string>;
export type ClickAnswer = Record<string, string | number>;

const NOTES: Record<number, string> = {
  0: "Success",
  [-1]: "SIGN CHECK FAILED!",
  [-2]: "Incorrect parameter amount",
  [-3]: "Action not found",
  [-4]: "Already paid",
  [-5]: "User does not exist",
  [-6]: "Transaction does not exist",
  [-7]: "Failed to update user",
  [-8]: "Error in request from click",
  [-9]: "Transaction cancelled",
};

/** md5(click_trans_id + service_id + secret + merchant_trans_id [+ merchant_prepare_id] + amount + action + sign_time). */
export function clickSign(p: ClickParams, secret: string): string {
  const prepareId = p.action === "1" ? (p.merchant_prepare_id ?? "") : "";
  return createHash("md5")
    .update(`${p.click_trans_id ?? ""}${p.service_id ?? ""}${secret}${p.merchant_trans_id ?? ""}${prepareId}${p.amount ?? ""}${p.action ?? ""}${p.sign_time ?? ""}`)
    .digest("hex");
}

/** Constant-time check of sign_string against one secret. */
export function clickSignValid(p: ClickParams, secret: string): boolean {
  const got = (p.sign_string ?? "").toLowerCase();
  const want = clickSign(p, secret);
  return got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

const REQUIRED = ["click_trans_id", "service_id", "merchant_trans_id", "amount", "action", "sign_time", "sign_string"] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function clickError(p: ClickParams, code: number): ClickAnswer {
  return { click_trans_id: p.click_trans_id ?? "", merchant_trans_id: p.merchant_trans_id ?? "", error: code, error_note: NOTES[code] ?? "Error" };
}

/** Is the request complete enough to check a signature at all? */
export function clickWellFormed(p: ClickParams): boolean {
  return REQUIRED.every((k) => typeof p[k] === "string" && p[k].length > 0 && p[k].length <= 128) && /^\d+$/.test(p.click_trans_id) && /^\d+$/.test(p.service_id);
}

/** "1000", "1000.0", "1000.00" -> tiyin; anything else -> null. */
function amountTiyin(raw: string): number | null {
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(raw)) return null;
  const [whole, frac = ""] = raw.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

/**
 * Handles Prepare (action 0) or Complete (action 1) after the signature matched
 * `signer` and the service id matched the signer's service.
 */
export async function handleClick(p: ClickParams, repo: PaymentRepo, signer: { id: string; status: string }, now: () => number = Date.now): Promise<ClickAnswer> {
  if (p.action !== "0" && p.action !== "1") return clickError(p, -3);
  if (!UUID.test(p.merchant_trans_id)) return clickError(p, -5);
  const payment = await repo.payment(p.merchant_trans_id);
  if (!payment || !signerMayActOn(signer, payment.credentialId)) return clickError(p, -5);
  const tiyin = amountTiyin(p.amount);
  if (tiyin === null || tiyin !== toTiyin(payment.amountUzs)) return clickError(p, -2);
  const clickError_ = Number(p.error ?? "0");

  if (p.action === "0") {
    if (payment.status === "paid" || payment.status === "refunded") return clickError(p, -4);
    if (payment.status === "cancelled" || payment.expiresAt.getTime() < now()) return clickError(p, -9);
    const existing = await repo.txnByProviderId(p.click_trans_id);
    let t: RepoTxn;
    if (existing) {
      if (existing.paymentId !== payment.id) return clickError(p, -6);
      if (existing.state !== 1) return clickError(p, existing.state === 2 ? -4 : -9);
      t = existing;
    } else {
      // A shopper who opened Click twice leaves an abandoned prepare behind: close it,
      // so the new one can go on (a payment has at most one live transaction).
      const live = await repo.liveTxnOf(payment.id);
      if (live?.state === 2) return clickError(p, -4);
      if (live) await repo.cancelTxn(live, BigInt(now()), 3);
      t = await repo.createTxn(payment, { providerTxnId: p.click_trans_id, providerTime: null, createTime: BigInt(now()), signerId: signer.id });
    }
    return { click_trans_id: p.click_trans_id, merchant_trans_id: p.merchant_trans_id, merchant_prepare_id: t.seq.toString(), error: 0, error_note: NOTES[0] };
  }

  // Complete
  const t = await repo.txnByProviderId(p.click_trans_id);
  if (!t || t.paymentId !== payment.id || t.seq.toString() !== (p.merchant_prepare_id ?? "")) return clickError(p, -6);
  if (t.state === 2) return clickError(p, -4);
  if (t.state !== 1) return clickError(p, -9);
  if (!Number.isInteger(clickError_) || clickError_ < 0) {
    // Click reports that the money did not move: close our side too.
    await repo.cancelTxn(t, BigInt(now()), 2);
    return clickError(p, -9);
  }
  const done = await repo.performTxn(t, BigInt(now()));
  return { click_trans_id: p.click_trans_id, merchant_trans_id: p.merchant_trans_id, merchant_confirm_id: done.seq.toString(), error: 0, error_note: NOTES[0] };
}
