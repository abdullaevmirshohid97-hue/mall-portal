import "server-only";
// ATMOS client (Stage 8 D): Uzcard, Humo, Visa and Mastercard in one hosted
// payment page. Docs: docs.atmos.uz (RESEARCH 2.4, read 2026-12-21).
//
// Unlike Payme and Click, ATMOS does not call us with a documented signature for
// invoices, so we never trust a browser redirect: the payment counts as paid only
// after OUR server asks ATMOS (with the store's token, over TLS) and ATMOS says
// the invoice is final and successful. ASSUMPTION (#89): "success && final" is the
// paid state; the full state list is not in the docs and is checked in sandbox.

import { z } from "zod";

export const ATMOS_BASE = () => (process.env.ATMOS_BASE_URL || "https://apigw.atmos.uz").replace(/\/$/, "");

export type AtmosKeys = { consumerKey: string; consumerSecret: string; storeId: string };

const tokens = new Map<string, { token: string; until: number }>();

const TokenSchema = z.object({ access_token: z.string().min(1).max(4096), expires_in: z.coerce.number().int().positive().max(86_400) });
const InvoiceSchema = z.object({
  payment_id: z.union([z.string(), z.number()]).transform(String),
  url: z.string().url(),
  status: z.object({ code: z.union([z.string(), z.number()]).transform(String) }).partial().optional(),
});
const InvoiceStateSchema = z.object({
  success: z.boolean().optional(),
  final: z.boolean().optional(),
  amount: z.coerce.number().optional(),
  state: z.unknown().optional(),
});

async function post(path: string, init: { headers: Record<string, string>; body: string }): Promise<unknown> {
  const res = await fetch(`${ATMOS_BASE()}${path}`, { method: "POST", headers: init.headers, body: init.body, signal: AbortSignal.timeout(10_000), redirect: "error" });
  if (!res.ok) throw new Error(`atmos ${path}: HTTP ${res.status}`);
  const text = await res.text();
  if (text.length > 64_000) throw new Error(`atmos ${path}: answer too large`);
  return JSON.parse(text) as unknown;
}

async function token(cacheKey: string, k: AtmosKeys): Promise<string> {
  const hit = tokens.get(cacheKey);
  if (hit && hit.until > Date.now()) return hit.token;
  const raw = await post("/token", {
    headers: { Authorization: `Basic ${Buffer.from(`${k.consumerKey}:${k.consumerSecret}`).toString("base64")}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials",
  });
  const t = TokenSchema.parse(raw);
  // Docs disagree on the lifetime (3600 vs a sample of 2525): renew a minute early.
  tokens.set(cacheKey, { token: t.access_token, until: Date.now() + Math.max(30, t.expires_in - 60) * 1000 });
  return t.access_token;
}

/** Creates a hosted invoice; amounts in tiyin. Returns ATMOS's payment id and the page to send the shopper to. */
export async function atmosCreateInvoice(
  cacheKey: string,
  k: AtmosKeys,
  inv: { requestId: string; account: string; amountTiyin: number; successUrl: string; title: string; ttlMin: number },
): Promise<{ paymentId: string; url: string }> {
  const bearer = await token(cacheKey, k);
  const raw = await post("/checkout/invoice/create", {
    headers: { Authorization: `Bearer ${bearer}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      request_id: inv.requestId,
      store_id: k.storeId,
      account: inv.account,
      amount: inv.amountTiyin,
      success_url: inv.successUrl,
      expiration_time: inv.ttlMin,
      items: [{ items_id: inv.requestId, name: inv.title.slice(0, 100), amount: inv.amountTiyin, quantity: 1 }],
    }),
  });
  const r = InvoiceSchema.parse(raw);
  const u = new URL(r.url);
  if (u.protocol !== "https:") throw new Error("atmos: checkout url is not https");
  return { paymentId: r.payment_id, url: r.url };
}

export type AtmosState = "paid" | "failed" | "open";

/** Asks ATMOS what happened to an invoice. */
export async function atmosInvoiceState(cacheKey: string, k: AtmosKeys, paymentId: string, expectTiyin: number): Promise<AtmosState> {
  const bearer = await token(cacheKey, k);
  const raw = await post("/checkout/invoice/get", {
    headers: { Authorization: `Bearer ${bearer}`, "Content-Type": "application/json" },
    body: JSON.stringify({ payment_id: paymentId }),
  });
  const s = InvoiceStateSchema.parse(raw);
  if (s.final && s.success) {
    // No amount in the answer is not proof of payment: we never mark money we could not check (S14).
    if (s.amount === undefined || s.amount !== expectTiyin) throw new Error("atmos: paid amount missing or differs from the invoice");
    return "paid";
  }
  if (s.final) return "failed";
  return "open";
}
