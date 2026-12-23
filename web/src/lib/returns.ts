// Returns and reviews (Stage 12; PRD F24, F25). Pure: shared by the server,
// the forms and the tests. The database repeats the money rules in triggers
// (migration 20261231090000_returns_reviews), so a bug here cannot over-refund.
import { z } from "zod";
import { localized, type FieldErrors, type LocalizedText, type Parsed } from "./catalog";

export const RETURN_REASONS = ["disliked", "size", "defect", "other"] as const;
export type ReturnReason = (typeof RETURN_REASONS)[number];
export const RETURN_STATUSES = ["requested", "approved", "rejected", "refunded", "withdrawn"] as const;
export type ReturnStatus = (typeof RETURN_STATUSES)[number];
export const REFUND_METHODS = ["cash", "provider"] as const;
export type RefundMethod = (typeof REFUND_METHODS)[number];
export const REVIEW_STATUSES = ["pending", "published", "hidden"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

/** Return photo: one per request, made smaller in the browser first (server actions take 1 MB). */
export const RETURN_PHOTO_MAX_BYTES = 950 * 1024;
export const RETURN_PHOTO_SIDE = 1600;

/** The day the return period ends (inclusive of the whole last day's time). */
export function returnDeadline(pickedUpAt: Date, days: number): Date {
  return new Date(pickedUpAt.getTime() + days * 86_400_000);
}

/**
 * What each order line actually cost after the order discount, in so'm. The
 * discount is spread over the lines by price, the left-over so'm going to the
 * largest remainders, so the lines add up to the order total exactly.
 */
export function paidPerLine(lines: { lineUzs: number }[], discountUzs: number): number[] {
  const total = lines.reduce((s, l) => s + l.lineUzs, 0);
  const discount = Math.max(0, Math.min(discountUzs, total));
  const exact = lines.map((l) => (total ? (discount * l.lineUzs) / total : 0));
  const share = exact.map(Math.floor);
  let left = discount - share.reduce((s, x) => s + x, 0);
  const order = exact.map((x, i) => [x - Math.floor(x), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of order) {
    if (left <= 0) break;
    share[i]! += 1;
    left--;
  }
  return lines.map((l, i) => l.lineUzs - share[i]!);
}

/**
 * Money back for `qty` more pieces of a line of which `before` were already
 * returned. Counted on the running total, so returning a line in parts gives
 * back exactly what the whole line cost, never a so'm more.
 */
export function refundForLine(paid: number, boughtQty: number, before: number, qty: number): number {
  if (qty <= 0 || before < 0 || before + qty > boughtQty) return 0;
  const upTo = (n: number) => Math.floor((paid * n) / boughtQty);
  return upTo(before + qty) - upTo(before);
}

/** First name only for a public review ("Aziza Karimova" -> "Aziza"). */
export function authorName(contactName: string): string {
  const first = contactName.trim().split(/\s+/)[0] ?? "";
  return first.slice(0, 40) || "—";
}

/** Stars only go live at once; words wait for the mall (ASSUMPTION #93). */
export const reviewStartsPublished = (body: string | null) => !body;

// ------------------------------------------------------------------ input

const KNOWN = new Set(["tooLong", "tooShort", "invalid", "required", "noLines", "notFound"]);
/** Like catalog's zodErrors, but keeps this module's own codes. */
function zodErrors(error: z.ZodError): FieldErrors {
  const errors: FieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_form";
    if (!errors[key]) errors[key] = KNOWN.has(issue.message) ? issue.message : "invalid";
  }
  return errors;
}

const requestShape = z.object({
  number: z.string().regex(/^[0-9A-Z]{4}-[0-9A-Z]{4}$/, "notFound"),
  reason: z.enum(RETURN_REASONS, "required"),
  description: z.string().trim().min(10, "tooShort").max(1000, "tooLong"),
  lines: z
    .array(z.object({ itemId: z.uuid("invalid"), qty: z.coerce.number().int("invalid").min(1, "invalid").max(100, "invalid") }))
    .min(1, "noLines")
    .max(100, "invalid"),
});
export type ReturnRequest = z.infer<typeof requestShape>;

/** `lines` come from form fields qty_<itemId>; zeros are left out. */
export function parseReturnRequest(raw: { number: unknown; reason: unknown; description: unknown; qty: Record<string, unknown> }): Parsed<ReturnRequest> {
  const lines = Object.entries(raw.qty)
    .map(([itemId, q]) => ({ itemId, qty: q }))
    .filter((l) => l.qty !== "" && l.qty !== "0" && l.qty !== 0 && l.qty != null);
  const r = requestShape.safeParse({ number: raw.number, reason: raw.reason, description: raw.description ?? "", lines });
  if (!r.success) {
    const errors = zodErrors(r.error);
    // Line errors are shown once, above the list.
    for (const k of Object.keys(errors)) if (k.startsWith("lines.")) errors.lines = errors[k]!;
    return { ok: false, errors };
  }
  return { ok: true, value: r.data };
}

const policyShape = z.object({
  days: z.coerce.number("invalid").int("invalid").min(0, "invalid").max(365, "tooLong"),
  terms: localized(1000),
});
export type PolicyInput = { days: number; terms: LocalizedText };

export function parsePolicy(raw: unknown): Parsed<PolicyInput> {
  const r = policyShape.safeParse(raw);
  if (!r.success) return { ok: false, errors: zodErrors(r.error) };
  return { ok: true, value: { days: r.data.days, terms: JSON.parse(JSON.stringify(r.data.terms)) as LocalizedText } };
}

const reviewShape = z.object({
  number: z.string().regex(/^[0-9A-Z]{4}-[0-9A-Z]{4}$/, "notFound"),
  rating: z.coerce.number("required").int("required").min(1, "required").max(5, "required"),
  body: z
    .string()
    .trim()
    .max(1000, "tooLong")
    .transform((v) => (v === "" ? null : v)),
});
export type ReviewInput = z.infer<typeof reviewShape>;

export function parseReview(raw: unknown): Parsed<ReviewInput> {
  const r = reviewShape.safeParse(raw);
  return r.success ? { ok: true, value: r.data } : { ok: false, errors: zodErrors(r.error) };
}

export function parseReply(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim();
  return v.length >= 1 && v.length <= 1000 ? v : null;
}

/** Average to one decimal (4.67 -> 4.7); null when nobody rated yet. */
export function averageRating(sum: number, count: number): number | null {
  return count > 0 ? Math.round((sum / count) * 10) / 10 : null;
}
