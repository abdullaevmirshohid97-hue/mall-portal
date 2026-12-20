// Promo code rules (Stage 4 B; PRD F27). Pure: shared by the service, the forms
// and tests. Dates are whole Tashkent days, like promotions.
import { z } from "zod";
import { zodErrors, type FieldErrors } from "./catalog";
import { dayStart, MAX_PROMOTION_DAYS } from "./promotions";

const DAY_MS = 24 * 60 * 60 * 1000;
export const PROMO_KINDS = ["percent", "amount"] as const;
export type PromoKind = (typeof PROMO_KINDS)[number];
/** Same rule as the promo_codes_code_format CHECK in the migration. */
export const CODE_FORMAT = /^[A-Z0-9][A-Z0-9-]{2,18}[A-Z0-9]$/;
export const MAX_PERCENT = 90;
export const MIN_AMOUNT_UZS = 1_000;
export const MAX_AMOUNT_UZS = 100_000_000;
export const MAX_USES = 1_000_000;

/** " qish 20 " -> "QISH20": what a cashier types is compared upper case, without spaces. */
export function normalizeCode(raw: unknown): string {
  return typeof raw === "string" ? raw.normalize("NFKC").toUpperCase().replace(/\s+/g, "") : "";
}

export type PromoCodeInput = {
  code: string;
  kind: PromoKind;
  value: number;
  startsAt: Date;
  endsAt: Date;
  maxUses: number | null;
  promotionId: string | null;
};

const shape = z.object({
  code: z.string().max(40, "tooLong"),
  kind: z.enum(PROMO_KINDS, "invalid"),
  value: z.string().trim().max(12, "invalid"),
  from: z.string().trim().max(10, "invalid"),
  to: z.string().trim().max(10, "invalid"),
  maxUses: z.string().trim().max(8, "invalid").optional(),
  promotionId: z.union([z.uuid("invalid"), z.literal("")]).optional(),
});

const wholeNumber = (s: string) => (/^\d+$/.test(s.replace(/[\s ]/g, "")) ? Number(s.replace(/[\s ]/g, "")) : NaN);

export function parsePromoCodeInput(raw: unknown, now: Date): { ok: true; value: PromoCodeInput } | { ok: false; errors: FieldErrors } {
  const r = shape.safeParse(raw);
  if (!r.success) return { ok: false, errors: zodErrors(r.error) };
  const v = r.data;
  const errors: FieldErrors = {};
  const code = normalizeCode(v.code);
  if (!code) errors.code = "required";
  else if (!CODE_FORMAT.test(code)) errors.code = "codeFormat";

  const value = wholeNumber(v.value);
  if (!v.value) errors.value = "required";
  else if (!Number.isSafeInteger(value)) errors.value = "invalid";
  else if (v.kind === "percent" && (value < 1 || value > MAX_PERCENT)) errors.value = "percentRange";
  else if (v.kind === "amount" && (value < MIN_AMOUNT_UZS || value > MAX_AMOUNT_UZS)) errors.value = "amountRange";

  let maxUses: number | null = null;
  if (v.maxUses) {
    maxUses = wholeNumber(v.maxUses);
    if (!Number.isSafeInteger(maxUses) || maxUses < 1 || maxUses > MAX_USES) errors.maxUses = "invalid";
  }

  const startsAt = dayStart(v.from);
  const last = dayStart(v.to);
  if (!startsAt) errors.from = v.from ? "dateInvalid" : "required";
  if (!last) errors.to = v.to ? "dateInvalid" : "required";
  let endsAt: Date | null = null;
  if (startsAt && last) {
    endsAt = new Date(last.getTime() + DAY_MS);
    if (last < startsAt) errors.to = "dateOrder";
    else if ((endsAt.getTime() - startsAt.getTime()) / DAY_MS > MAX_PROMOTION_DAYS) errors.to = "promoTooLong";
    else if (endsAt <= now) errors.to = "datePast";
  }
  if (Object.keys(errors).length || !startsAt || !endsAt) return { ok: false, errors };
  return { ok: true, value: { code, kind: v.kind, value, startsAt, endsAt, maxUses, promotionId: v.promotionId || null } };
}

/** Discount on an order of `orderUzs` so'm: a percent rounds down to whole so'm; never more than the order. */
export function discountFor(kind: PromoKind, value: number, orderUzs: number): number {
  const raw = kind === "percent" ? Math.floor((orderUzs * value) / 100) : value;
  return Math.max(0, Math.min(orderUzs, raw));
}

export type CodeState = "scheduled" | "active" | "ended" | "used" | "off";

/** Why a code can or cannot be used right now (the cashier sees this word). */
export function codeState(c: { active: boolean; startsAt: Date; endsAt: Date; uses: number; maxUses: number | null }, now: Date): CodeState {
  if (!c.active) return "off";
  if (now < c.startsAt) return "scheduled";
  if (now >= c.endsAt) return "ended";
  if (c.maxUses !== null && c.uses >= c.maxUses) return "used";
  return "active";
}

/** "20%" or "50 000 so'm". */
export function formatDiscount(kind: PromoKind, value: number): string {
  return kind === "percent" ? `${value}%` : `${new Intl.NumberFormat("ru-RU").format(value).replace(/ /g, " ")} so'm`;
}
