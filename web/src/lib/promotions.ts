// Promotion rules (Stage 4 A; PRD F6). Pure: shared by the services, the forms
// and tests. A promotion runs whole days in Tashkent time (UTC+5, no daylight
// saving): from 00:00 of the first day until 24:00 of the last day. After that
// it is gone from the site by itself (RLS hides it), see the migration.
import { z } from "zod";
import { localized, zodErrors, type FieldErrors, type LocalizedText } from "./catalog";

/** Tashkent has been UTC+5 all year since 1992. */
const TZ = "+05:00";
const DAY_MS = 24 * 60 * 60 * 1000;
/** A promotion longer than a year is a mistake in the dates, not a promotion. */
export const MAX_PROMOTION_DAYS = 366;
/** Products on one promotion (a big sale can hold a store's whole catalog page). */
export const MAX_PROMOTION_PRODUCTS = 100;

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** "2026-12-20" -> 2026-12-20T00:00 Tashkent as a Date; null when it is not a real day. */
export function dayStart(day: string): Date | null {
  if (!DATE.test(day)) return null;
  const d = new Date(`${day}T00:00:00${TZ}`);
  if (Number.isNaN(d.getTime())) return null;
  // new Date() rolls "2026-02-30" over to March: refuse it.
  return tashkentDay(d) === day ? d : null;
}

/** The Tashkent calendar day of an instant, as "YYYY-MM-DD". */
export function tashkentDay(at: Date): string {
  return new Date(at.getTime() + 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** The last day a promotion runs: ends_at is the exclusive end (next day 00:00). */
export function lastDay(endsAt: Date): string {
  return tashkentDay(new Date(endsAt.getTime() - 1));
}

export type PromotionInput = {
  title: LocalizedText;
  terms: LocalizedText;
  startsAt: Date;
  endsAt: Date;
  productIds: string[];
};

const shape = z.object({
  title: localized(120),
  terms: localized(1000),
  from: z.string().trim().max(10, "invalid"),
  to: z.string().trim().max(10, "invalid"),
  productIds: z.array(z.uuid("invalid")).max(MAX_PROMOTION_PRODUCTS, "tooLong").default([]),
});

/**
 * Validates a promotion form. `now` decides "the last day is already over":
 * a new or changed promotion must still have a day to run.
 */
export function parsePromotionInput(raw: unknown, now: Date): { ok: true; value: PromotionInput } | { ok: false; errors: FieldErrors } {
  const r = shape.safeParse(raw);
  if (!r.success) return { ok: false, errors: zodErrors(r.error) };
  const v = r.data;
  const errors: FieldErrors = {};
  if (!v.title.uz) errors["title.uz"] = "required";
  const startsAt = dayStart(v.from);
  const lastStart = dayStart(v.to);
  if (!startsAt) errors.from = v.from ? "dateInvalid" : "required";
  if (!lastStart) errors.to = v.to ? "dateInvalid" : "required";
  let endsAt: Date | null = null;
  if (startsAt && lastStart) {
    endsAt = new Date(lastStart.getTime() + DAY_MS);
    if (lastStart < startsAt) errors.to = "dateOrder";
    else if ((endsAt.getTime() - startsAt.getTime()) / DAY_MS > MAX_PROMOTION_DAYS) errors.to = "promoTooLong";
    else if (endsAt <= now) errors.to = "datePast";
  }
  if (Object.keys(errors).length || !startsAt || !endsAt) return { ok: false, errors };
  return {
    ok: true,
    value: { title: v.title, terms: v.terms, startsAt, endsAt, productIds: [...new Set(v.productIds)] },
  };
}

export type PromotionPhase = "scheduled" | "active" | "ended";

/** Where a promotion is in time; the site shows only "active" + published. */
export function promotionPhase(p: { startsAt: Date; endsAt: Date }, now: Date): PromotionPhase {
  if (now < p.startsAt) return "scheduled";
  if (now >= p.endsAt) return "ended";
  return "active";
}

/** Whole days left, counting today (shown as "3 kun qoldi"); 0 once it ended. */
export function daysLeft(endsAt: Date, now: Date): number {
  const ms = endsAt.getTime() - now.getTime();
  return ms <= 0 ? 0 : Math.ceil(ms / DAY_MS);
}

/** `sizes` for a banner <img>: full width on phones, one column of the list on wide screens. */
export const BANNER_SIZES = "(min-width: 1024px) 720px, 100vw";
