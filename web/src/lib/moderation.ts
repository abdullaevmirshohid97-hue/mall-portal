// Product review rules (Stage 2B; PRD F9). Pure: used by the cabinet service,
// the admin queue and tests. The database repeats the key rule in a trigger
// (migration 20261214210000_product_review), so a bug here cannot publish.
//
// ASSUMPTION (OPEN_QUESTIONS #65): what customers read (name, description,
// category, MXIK, photos) is reviewed; price, sale price, "in stock" and the
// order of products change at once, because stores change them every day.

export type ReviewStatus = "draft" | "pending" | "published" | "hidden";

export type ProductContent = {
  name: unknown;
  description: unknown;
  categoryId: string | null;
  mxik: string | null;
};

/** Stable JSON: key order does not count as a change. */
function stable(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj)
    .filter((k) => obj[k] !== undefined && obj[k] !== "")
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stable(obj[k])}`)
    .join(",")}}`;
}

/** True when anything a customer reads has changed. */
export function contentChanged(before: ProductContent, after: ProductContent): boolean {
  return (
    stable(before.name) !== stable(after.name) ||
    stable(before.description) !== stable(after.description) ||
    (before.categoryId ?? null) !== (after.categoryId ?? null) ||
    (before.mxik ?? null) !== (after.mxik ?? null)
  );
}

/**
 * The status a store's save really gets.
 * - draft / hidden: at once (taking something off the site needs no review).
 * - published: at once if the store is trusted (review off), or if the product
 *   is already live and only price/stock changed; otherwise it waits (pending).
 */
export function nextStatus(input: {
  requested: "draft" | "published" | "hidden";
  before: ReviewStatus | null;
  requiresReview: boolean;
  changed: boolean;
}): ReviewStatus {
  const { requested, before, requiresReview, changed } = input;
  if (requested !== "published") return requested;
  if (!requiresReview) return "published";
  if (before === "published" && !changed) return "published";
  return "pending";
}

/** A rejection must say why, so the store can fix it. */
export function parseReviewNote(raw: unknown): { ok: true; note: string } | { ok: false; error: "required" | "tooLong" } {
  const note = typeof raw === "string" ? raw.trim().replace(/\s+/g, " ") : "";
  if (note.length < 3) return { ok: false, error: "required" };
  if (note.length > 500) return { ok: false, error: "tooLong" };
  return { ok: true, note };
}
