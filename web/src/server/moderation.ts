import "server-only";
// Mall review of store products (Stage 2B; PRD F9). Admin side: the queue,
// approve, send back with a reason. Same shape as the catalog service:
// role check -> one transaction with the mall-staff RLS context -> audit row.
import { Prisma } from "@/generated/prisma/client";
import type { FieldErrors, LocalizedText } from "@/lib/catalog";
import { parseReviewNote } from "@/lib/moderation";
import { canCatalog } from "@/lib/permissions";
import { productPublishGaps, type PublishGap } from "@/lib/products";
import type { Actor } from "./catalog";
import { withDbContext } from "./db";

export type ReviewResult = { ok: true; id: string } | { ok: false; errors: FieldErrors; gaps?: PublishGap[] };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const FORBIDDEN: ReviewResult = { ok: false, errors: { _form: "forbidden" } };
const NOT_FOUND: ReviewResult = { ok: false, errors: { _form: "notFound" } };
/** Someone else already decided, or the store withdrew it. */
const NOT_PENDING: ReviewResult = { ok: false, errors: { _form: "notPending" } };

const ctx = (a: Actor) => ({ userId: a.userId, storeIds: [], isMallStaff: true });
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
/** Reviewing changes what customers see: the same right as editing the catalog. */
const mayReview = (a: Actor) => canCatalog(a.role, "edit");

const queueSelect = {
  id: true,
  name: true,
  description: true,
  priceUzs: true,
  salePriceUzs: true,
  mxik: true,
  updatedAt: true,
  storeId: true,
  categoryId: true,
  // Only ONE relation here: inside a transaction Prisma loads several relations
  // in parallel on the same connection (pg warns; pg@9 will refuse). Stores and
  // categories are read below, one query after the other.
  images: {
    select: { id: true, width: true, height: true, widths: true },
    orderBy: [{ position: "asc" }, { createdAt: "asc" }],
  },
} satisfies Prisma.ProductSelect;

export type QueueItem = Omit<Prisma.ProductGetPayload<{ select: typeof queueSelect }>, "name" | "description"> & {
  name: LocalizedText;
  description: LocalizedText;
  store: { id: string; name: LocalizedText; unit: string | null };
  category: { name: LocalizedText } | null;
};

/** Oldest first: whoever waited longest is reviewed first. Null = not allowed. */
export async function listReviewQueue(a: Actor, limit = 50): Promise<QueueItem[] | null> {
  if (!mayReview(a)) return null;
  return withDbContext(ctx(a), async (tx) => {
    const rows = await tx.product.findMany({ where: { status: "pending" }, select: queueSelect, orderBy: { updatedAt: "asc" }, take: limit });
    const stores = await tx.store.findMany({
      where: { id: { in: [...new Set(rows.map((r) => r.storeId))] } },
      select: { id: true, name: true, unit: true },
    });
    const categoryIds = [...new Set(rows.flatMap((r) => (r.categoryId ? [r.categoryId] : [])))];
    const categories = categoryIds.length
      ? await tx.category.findMany({ where: { id: { in: categoryIds } }, select: { id: true, name: true } })
      : [];
    const storeById = new Map(stores.map((st) => [st.id, { ...st, name: st.name as LocalizedText }]));
    const categoryById = new Map(categories.map((c) => [c.id, { name: c.name as LocalizedText }]));
    return rows.map((r) => ({
      ...r,
      name: r.name as LocalizedText,
      description: (r.description ?? {}) as LocalizedText,
      store: storeById.get(r.storeId) ?? { id: r.storeId, name: {}, unit: null },
      category: r.categoryId ? (categoryById.get(r.categoryId) ?? null) : null,
    }));
  });
}

export async function countReviewQueue(a: Actor): Promise<number> {
  if (!mayReview(a)) return 0;
  return withDbContext(ctx(a), (tx) => tx.product.count({ where: { status: "pending" } }));
}

/**
 * `seen` is the product's updated_at as the reviewer's page showed it. If the
 * store changed the product (text or photos) after that, the decision is refused
 * ("changed") so nobody approves a version they did not look at.
 */
async function decide(a: Actor, id: unknown, seen: unknown, decision: "approve" | "reject", note?: string): Promise<ReviewResult> {
  if (!mayReview(a)) return FORBIDDEN;
  if (!isId(id)) return NOT_FOUND;
  return withDbContext(ctx(a), async (tx) => {
    // Lock: the store may be saving the same product right now.
    const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM products WHERE id = ${id}::uuid FOR UPDATE`;
    if (!locked.length) return NOT_FOUND;
    const p = await tx.product.findUniqueOrThrow({
      where: { id },
      select: { status: true, storeId: true, name: true, priceUzs: true, reviewNote: true, updatedAt: true, _count: { select: { images: true } } },
    });
    if (p.status !== "pending") return NOT_PENDING;
    if (typeof seen !== "string" || p.updatedAt.toISOString() !== seen) return { ok: false, errors: { _form: "changed" } };
    if (decision === "approve") {
      const gaps = productPublishGaps({ name: p.name as LocalizedText, priceUzs: p.priceUzs, imageCount: p._count.images });
      if (gaps.length) return { ok: false, errors: { _form: "publishBlocked" }, gaps };
    }
    const after = decision === "approve" ? { status: "published" as const, reviewNote: null } : { status: "draft" as const, reviewNote: note! };
    await tx.product.update({ where: { id }, data: after });
    await tx.auditLog.create({
      data: {
        actorId: a.userId,
        actorKind: "staff",
        action: decision === "approve" ? "product.review.approve" : "product.review.reject",
        entity: "product",
        entityId: id,
        storeId: p.storeId,
        before: json({ status: p.status, reviewNote: p.reviewNote }),
        after: json(after),
      },
    });
    return { ok: true as const, id };
  });
}

export function approveProduct(a: Actor, id: unknown, seen: unknown): Promise<ReviewResult> {
  return decide(a, id, seen, "approve");
}

/** Back to draft with the reason; the store sees it in the cabinet and sends it again. */
export async function rejectProduct(a: Actor, id: unknown, seen: unknown, rawNote: unknown): Promise<ReviewResult> {
  if (!mayReview(a)) return FORBIDDEN;
  const parsed = parseReviewNote(rawNote);
  if (!parsed.ok) return { ok: false, errors: { note: parsed.error } };
  return decide(a, id, seen, "reject", parsed.note);
}
