// Orders and customer sign-in rules (Stage 10; PRD F23, F32, #37). Pure: no
// database. The database repeats the limits (migration 20261229090000_orders).

import { ORDER_STEPS, type OrderStep } from "./cart";
import { createHmac } from "node:crypto";

import { MAX_CART_LINES, MAX_LINE_QTY } from "./cart";

export { MAX_CART_LINES, MAX_LINE_QTY };
export const ORDER_STATUSES = ["pending_payment", "new", "ready", "picked_up", "cancelled"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** Minutes an unpaid online order holds its stock (the payment link lives as long). */
export const ONLINE_HOLD_MIN = 15;
/** Hours a pay-at-pickup order holds its stock before it is cancelled (ASSUMPTION #91). */
export const PICKUP_HOLD_HOURS = 72;
export const OTP_TTL_MIN = 5;
export const OTP_MAX_ATTEMPTS = 5;
export const SESSION_DAYS = 30;

const NEXT: Record<OrderStatus, OrderStatus[]> = {
  pending_payment: ["new", "cancelled"],
  new: ["ready", "cancelled"],
  ready: ["picked_up", "cancelled"],
  picked_up: [],
  cancelled: [],
};

/** Same table as the orders_guard trigger. */
export function canMove(from: OrderStatus, to: OrderStatus): boolean {
  return NEXT[from].includes(to);
}

/** "90 123-45-67", "+998 90 123 45 67", "998901234567" -> "+998901234567"; anything else -> null. */
export function normalizePhone(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const digits = raw.replace(/[\s()\-.]/g, "").replace(/^\+/, "");
  if (/^\d{9}$/.test(digits)) return `+998${digits}`;
  if (/^998\d{9}$/.test(digits)) return `+${digits}`;
  return null;
}

/** "+998 90 123 45 67" for display. */
export function formatPhone(phone: string): string {
  const m = /^\+998(\d{2})(\d{3})(\d{2})(\d{2})$/.exec(phone);
  return m ? `+998 ${m[1]} ${m[2]} ${m[3]} ${m[4]}` : phone;
}

/** HMAC of a sign-in code bound to its phone: the table never holds the code itself. */
export function otpHash(secret: string, phone: string, code: string): string {
  return createHmac("sha256", secret).update(`otp:${phone}:${code}`).digest("base64url");
}

/**
 * The 6-digit code the customer shows at pickup. Derived from the order id and a
 * server secret, so it is stored nowhere: a database copy alone does not reveal it.
 */
export function pickupCode(secret: string, orderId: string): string {
  const h = createHmac("sha256", secret).update(`pickup:${orderId}`).digest();
  return String(h.readUInt32BE(0) % 1_000_000).padStart(6, "0");
}

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // Crockford base32: no I, L, O, U

/** "7K3Q-9XA2" from 8 random bytes (the caller passes crypto.randomBytes(8)). */
export function orderNumber(bytes: Uint8Array): string {
  const chars = Array.from(bytes.slice(0, 8), (b) => ALPHABET[b % 32]).join("");
  return `${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
}

export type CartLine = { variantId: string; qty: number };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The cart as the browser sends it: at most 30 lines, 1-20 each, duplicates merged. */
export function parseCart(raw: unknown): CartLine[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_CART_LINES) return null;
  const merged = new Map<string, number>();
  for (const line of raw) {
    if (typeof line !== "object" || line === null) return null;
    const { variantId, qty } = line as { variantId?: unknown; qty?: unknown };
    if (typeof variantId !== "string" || !UUID.test(variantId)) return null;
    if (typeof qty !== "number" || !Number.isInteger(qty) || qty < 1 || qty > MAX_LINE_QTY) return null;
    merged.set(variantId.toLowerCase(), Math.min(MAX_LINE_QTY, (merged.get(variantId.toLowerCase()) ?? 0) + qty));
  }
  return [...merged].map(([variantId, qty]) => ({ variantId, qty }));
}

/** What one item costs now: the variant's own price, else the sale price when lower, else the price. */
export function unitPrice(p: { priceUzs: number; salePriceUzs: number | null }, v: { priceUzs: number | null }): number {
  if (v.priceUzs != null) return v.priceUzs;
  return p.salePriceUzs != null && p.salePriceUzs < p.priceUzs ? p.salePriceUzs : p.priceUzs;
}

export type CheckoutInput = {
  name: string;
  phone: string;
  fulfilment: "pickup" | "delivery";
  address: string | null;
  payMode: "online" | "on_pickup";
  provider: "payme" | "click" | "atmos" | null;
  note: string | null;
  promoCode: string | null;
};

type Parsed<T> = { ok: true; value: T } | { ok: false; errors: Record<string, string> };
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export function parseCheckout(raw: Record<string, unknown>): Parsed<CheckoutInput> {
  const errors: Record<string, string> = {};
  const name = text(raw.name);
  if (name.length < 1 || name.length > 80) errors.name = "required";
  const phone = normalizePhone(raw.phone);
  if (!phone) errors.phone = "phone";
  const fulfilment = raw.fulfilment === "delivery" ? "delivery" : "pickup";
  const address = text(raw.address) || null;
  if (fulfilment === "delivery" && (!address || address.length < 5 || address.length > 300)) errors.address = "address";
  const payMode = raw.payMode === "online" ? "online" : "on_pickup";
  const provider = raw.provider === "payme" || raw.provider === "click" || raw.provider === "atmos" ? raw.provider : null;
  if (payMode === "online" && !provider) errors.provider = "required";
  const note = text(raw.note).slice(0, 501) || null;
  if (note && note.length > 500) errors.note = "tooLong";
  const promo = text(raw.promoCode).toUpperCase() || null;
  if (promo && !/^[A-Z0-9-]{4,20}$/.test(promo)) errors.promoCode = "promoFormat";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { name, phone: phone!, fulfilment, address: fulfilment === "delivery" ? address : null, payMode, provider: payMode === "online" ? provider : null, note, promoCode: promo } };
}

// ------------------------------------------------------------------ extra steps (F23)

/** Form values -> a clean list in the fixed order (unknown ones dropped). */
export const parseOrderSteps = (raw: readonly unknown[]): OrderStep[] => ORDER_STEPS.filter((s) => raw.includes(s));

/** The step an order can move to now, or null. */
export function nextStep(o: { status: string; step: string | null; fulfilment: string }, steps: readonly string[]): OrderStep | null {
  const open: readonly OrderStep[] = o.status === "new" ? ["accepted", "packing"] : o.status === "ready" && o.fulfilment === "delivery" ? ["on_the_way"] : [];
  const usable = open.filter((s) => steps.includes(s));
  const at = o.step === null ? -1 : usable.indexOf(o.step as OrderStep);
  // A step the store no longer uses: carry on with whatever comes after it.
  if (o.step !== null && at === -1) return usable.find((s) => ORDER_STEPS.indexOf(s) > ORDER_STEPS.indexOf(o.step as OrderStep)) ?? null;
  return usable[at + 1] ?? null;
}
