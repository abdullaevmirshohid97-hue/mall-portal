import "server-only";
// Promotions (Stage 4 A; PRD F6). Three sides, one shape as the rest of the app:
// permission -> validation -> one transaction with the RLS context -> audit row.
//   cabinet: a store runs promotions on its own products (switch "canPromote", F29);
//            under review (F9) a new or changed promotion waits for the mall;
//   admin:   mall campaigns (no store), the review queue, hiding any promotion;
//   site:    only published promotions inside their dates (RLS repeats this).
// The database repeats the store rules in promotions_guard, so a bug here cannot
// publish past review or put another store's product on a promotion.
import { randomUUID } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import type { FieldErrors, LocalizedText } from "@/lib/catalog";
import { nextStatus, parseReviewNote, type ReviewStatus } from "@/lib/moderation";
import { canPromotions, canReview } from "@/lib/permissions";
import { parsePromotionInput, type PromotionInput } from "@/lib/promotions";
import type { Actor } from "./catalog";
import { withDbContext, withPublicDb } from "./db";
import { inspectImage, mediaQueueLength, removeImageFiles, writeImageFiles } from "./media";
import { floorLevels } from "./public-map";
import type { TenantContext } from "./tenant";

export type PromotionResult = { ok: true; id: string; status?: ReviewStatus } | { ok: false; errors: FieldErrors };

/** Cabinet actor. Build it only from getTenant() (membership and switches read from the DB). */
export type PromoActor = { userId: string; storeId: string; canPromote: boolean; requiresReview: boolean };

export function promoActor(t: TenantContext): PromoActor | null {
  return t.store ? { userId: t.session.userId, storeId: t.store.id, canPromote: t.perms.canPromote, requiresReview: t.requiresReview } : null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const fail = (errors: FieldErrors): PromotionResult => ({ ok: false, errors });
const FORBIDDEN = fail({ _form: "forbidden" });
const NOT_FOUND = fail({ _form: "notFound" });
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
/** Same queue cap as the other photo uploads. */
const MAX_MEDIA_QUEUE = 8;
/** Banner originals of mall campaigns live under originals/mall/ (no store folder). */
const MALL_FOLDER = "mall";

type Tx = Parameters<Parameters<typeof withDbContext>[1]>[0];
const tenantCtx = (a: PromoActor) => ({ userId: a.userId, storeIds: [a.storeId], isMallStaff: false });
const staffCtx = (a: Actor) => ({ userId: a.userId, storeIds: [], isMallStaff: true });

const promotionSelect = {
  id: true,
  storeId: true,
  title: true,
  terms: true,
  startsAt: true,
  endsAt: true,
  status: true,
  reviewNote: true,
  bannerId: true,
  bannerWidth: true,
  bannerHeight: true,
  bannerWidths: true,
  updatedAt: true,
  products: { select: { productId: true } },
} satisfies Prisma.PromotionSelect;

type Row = Prisma.PromotionGetPayload<{ select: typeof promotionSelect }>;

export type PromotionRecord = Omit<Row, "title" | "terms" | "products" | "status"> & {
  title: LocalizedText;
  terms: LocalizedText;
  status: ReviewStatus;
  productIds: string[];
};

function record(r: Row): PromotionRecord {
  const { products, ...rest } = r;
  return {
    ...rest,
    title: r.title as LocalizedText,
    terms: (r.terms ?? {}) as LocalizedText,
    status: r.status as ReviewStatus,
    productIds: products.map((p) => p.productId),
  };
}

async function audit(tx: Tx, actorId: string, storeId: string | null, action: string, entityId: string, before: unknown, after: unknown) {
  // createMany = plain INSERT: a store member may write audit rows but not read them back.
  await tx.auditLog.createMany({
    data: [
      {
        actorId,
        actorKind: "staff",
        action,
        entity: "promotion",
        entityId,
        storeId,
        before: before === null ? Prisma.DbNull : json(before),
        after: after === null ? Prisma.DbNull : json(after),
      },
    ],
  });
}

/** What the audit log keeps of a promotion (no banner file facts). */
const snapshot = (p: { title: unknown; terms: unknown; startsAt: Date; endsAt: Date; status: string; bannerId?: string | null }, productIds: string[]) => ({
  title: p.title,
  terms: p.terms,
  startsAt: p.startsAt,
  endsAt: p.endsAt,
  status: p.status,
  bannerId: p.bannerId ?? null,
  productIds,
});

function guardHit(error: unknown): "review" | "store" | "forbidden" | null {
  const text = error instanceof Error ? `${error.message} ${String((error as { cause?: unknown }).cause ?? "")}` : "";
  if (/needs mall review/.test(text)) return "review";
  if (/holds only its own products/.test(text)) return "store";
  if (/may not run promotions/.test(text)) return "forbidden";
  return null;
}

const REQUESTS = ["draft", "published", "hidden"] as const;
type Requested = (typeof REQUESTS)[number];
const requestedOf = (v: unknown): Requested => ((REQUESTS as readonly unknown[]).includes(v) ? (v as Requested) : "draft");

/** The text, dates or banner changed: under review the mall has to see it again. */
function changed(before: { title: unknown; terms: unknown; startsAt: Date; endsAt: Date }, after: PromotionInput): boolean {
  return (
    JSON.stringify(before.title) !== JSON.stringify(after.title) ||
    JSON.stringify(before.terms ?? {}) !== JSON.stringify(after.terms) ||
    before.startsAt.getTime() !== after.startsAt.getTime() ||
    before.endsAt.getTime() !== after.endsAt.getTime()
  );
}

async function replaceProducts(tx: Tx, promotionId: string, productIds: string[]) {
  await tx.promotionProduct.deleteMany({ where: { promotionId } });
  if (productIds.length) await tx.promotionProduct.createMany({ data: productIds.map((productId) => ({ promotionId, productId })) });
}

// ---------------------------------------------------------------- cabinet

export async function listStorePromotions(a: PromoActor): Promise<PromotionRecord[]> {
  const rows = await withDbContext(tenantCtx(a), (tx) =>
    tx.promotion.findMany({ where: { storeId: a.storeId }, select: promotionSelect, orderBy: [{ endsAt: "desc" }, { createdAt: "desc" }] }),
  );
  return rows.map(record);
}

export async function getStorePromotion(a: PromoActor, id: unknown): Promise<PromotionRecord | null> {
  if (!isId(id)) return null;
  const row = await withDbContext(tenantCtx(a), (tx) => tx.promotion.findFirst({ where: { id, storeId: a.storeId }, select: promotionSelect }));
  return row ? record(row) : null;
}

/** Products the store can put on a promotion (all of its own; only live ones show on the site). */
export async function listPromoProductOptions(a: PromoActor) {
  const rows = await withDbContext(tenantCtx(a), (tx) =>
    tx.product.findMany({
      where: { storeId: a.storeId },
      select: { id: true, name: true, priceUzs: true, salePriceUzs: true, status: true },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
      take: 500,
    }),
  );
  return rows.map((r) => ({ ...r, name: r.name as LocalizedText }));
}

/**
 * Creates (id = null) or changes a store promotion. `requested` is the button the
 * store pressed: draft, published (go live / send to the mall) or hidden.
 */
export async function saveStorePromotion(a: PromoActor, id: unknown, raw: unknown, requestedRaw: unknown, now = new Date()): Promise<PromotionResult> {
  if (!a.canPromote) return FORBIDDEN;
  if (id !== null && !isId(id)) return NOT_FOUND;
  const parsed = parsePromotionInput(raw, now);
  if (!parsed.ok) return fail(parsed.errors);
  const v = parsed.value;
  const requested = requestedOf(requestedRaw);
  try {
    return await withDbContext(tenantCtx(a), async (tx) => {
      // Products must be this store's own (the DB trigger says the same).
      if (v.productIds.length) {
        const own = await tx.product.count({ where: { id: { in: v.productIds }, storeId: a.storeId } });
        if (own !== v.productIds.length) return fail({ productIds: "invalid" });
      }
      if (id === null) {
        const status = nextStatus({ requested, before: null, requiresReview: a.requiresReview, changed: true });
        const newId = randomUUID();
        const data = { id: newId, storeId: a.storeId, title: json(v.title), terms: json(v.terms), startsAt: v.startsAt, endsAt: v.endsAt, status, createdById: a.userId };
        await tx.promotion.createMany({ data: [data] });
        await replaceProducts(tx, newId, v.productIds);
        await audit(tx, a.userId, a.storeId, "promotion.create", newId, null, snapshot(data, v.productIds));
        return { ok: true as const, id: newId, status };
      }
      const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM promotions WHERE id = ${id}::uuid AND store_id = ${a.storeId}::uuid FOR UPDATE`;
      if (!locked.length) return NOT_FOUND;
      const before = await tx.promotion.findUniqueOrThrow({ where: { id }, select: { ...promotionSelect, hiddenByMall: true } });
      // Hidden by the mall: publishing again goes through the mall's review, even for a trusted store.
      const status = nextStatus({ requested, before: before.status as ReviewStatus, requiresReview: a.requiresReview || before.hiddenByMall, changed: changed(before, v) });
      const after = { title: json(v.title), terms: json(v.terms), startsAt: v.startsAt, endsAt: v.endsAt, status, reviewNote: null };
      await tx.promotion.update({ where: { id }, data: after, select: { id: true } });
      await replaceProducts(tx, id, v.productIds);
      await audit(
        tx,
        a.userId,
        a.storeId,
        "promotion.update",
        id,
        snapshot(before, before.products.map((p) => p.productId)),
        snapshot({ ...after, bannerId: before.bannerId }, v.productIds),
      );
      return { ok: true as const, id, status };
    });
  } catch (error) {
    const hit = guardHit(error);
    if (hit === "review") return fail({ _form: "reviewChanged" });
    if (hit === "store") return fail({ productIds: "invalid" });
    if (hit === "forbidden") return FORBIDDEN;
    throw error;
  }
}

/** Taking a promotion off the site needs no review. */
export async function hideStorePromotion(a: PromoActor, id: unknown): Promise<PromotionResult> {
  if (!a.canPromote) return FORBIDDEN;
  if (!isId(id)) return NOT_FOUND;
  return withDbContext(tenantCtx(a), async (tx) => {
    const p = await tx.promotion.findFirst({ where: { id, storeId: a.storeId }, select: { status: true } });
    if (!p) return NOT_FOUND;
    await tx.promotion.update({ where: { id }, data: { status: "hidden" }, select: { id: true } });
    await audit(tx, a.userId, a.storeId, "promotion.hide", id, { status: p.status }, { status: "hidden" });
    return { ok: true as const, id, status: "hidden" as const };
  });
}

export async function deleteStorePromotion(a: PromoActor, id: unknown): Promise<PromotionResult> {
  if (!a.canPromote) return FORBIDDEN;
  if (!isId(id)) return NOT_FOUND;
  const row = await withDbContext(tenantCtx(a), async (tx) => {
    const p = await tx.promotion.findFirst({ where: { id, storeId: a.storeId }, select: { ...promotionSelect, bannerFormat: true } });
    if (!p) return null;
    await tx.promotion.delete({ where: { id }, select: { id: true } });
    await audit(tx, a.userId, a.storeId, "promotion.delete", id, snapshot(p, p.products.map((x) => x.productId)), null);
    return p;
  });
  if (!row) return NOT_FOUND;
  if (row.bannerId && row.bannerFormat) await removeImageFiles(a.storeId, row.bannerId, row.bannerFormat);
  return { ok: true, id: row.id };
}

// ----------------------------------------------------------------- banner

export type BannerOwner = { kind: "store"; a: PromoActor } | { kind: "mall"; a: Actor };

/**
 * Sets (or replaces) a promotion's banner. Order: check -> write files -> DB row;
 * the files are removed again if the DB step fails. A new banner on a live store
 * promotion under review sends it back to the mall (the guard insists).
 */
export async function setPromotionBanner(owner: BannerOwner, id: unknown, file: Buffer | Blob | unknown): Promise<PromotionResult> {
  if (owner.kind === "store" ? !owner.a.canPromote : !canPromotions(owner.a.access, "edit")) return FORBIDDEN;
  if (!isId(id)) return NOT_FOUND;
  let buffer: Buffer;
  if (Buffer.isBuffer(file)) buffer = file;
  else if (file instanceof Blob) buffer = Buffer.from(await file.arrayBuffer());
  else return fail({ image: "imageMissing" });
  if (buffer.byteLength === 0) return fail({ image: "imageMissing" });
  if (mediaQueueLength() >= MAX_MEDIA_QUEUE) return fail({ image: "imageBusy" });
  const inspected = await inspectImage(buffer);
  if (!inspected.ok) return fail({ image: inspected.error });

  const ctx = owner.kind === "store" ? tenantCtx(owner.a) : staffCtx(owner.a);
  const where = owner.kind === "store" ? { id, storeId: owner.a.storeId } : { id, storeId: null };
  const exists = await withDbContext(ctx, (tx) => tx.promotion.count({ where }));
  if (!exists) return NOT_FOUND;

  const folder = owner.kind === "store" ? owner.a.storeId : MALL_FOLDER;
  const bannerId = randomUUID();
  const image = inspected.image;
  let old: { bannerId: string | null; bannerFormat: string | null } | null = null;
  try {
    await writeImageFiles(folder, bannerId, buffer, image);
    const result = await withDbContext(ctx, async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM promotions WHERE id = ${id}::uuid FOR UPDATE`;
      if (!locked.length) return NOT_FOUND;
      const before = await tx.promotion.findFirst({ where, select: { status: true, bannerId: true, bannerFormat: true } });
      if (!before) return NOT_FOUND;
      old = before;
      // Under review a live store promotion with a new picture waits for the mall again.
      const status =
        owner.kind === "store" && owner.a.requiresReview && before.status === "published" ? ("pending" as const) : (before.status as ReviewStatus);
      await tx.promotion.update({
        where: { id },
        data: { bannerId, bannerFormat: image.format, bannerWidth: image.width, bannerHeight: image.height, bannerWidths: image.widths, status },
        select: { id: true },
      });
      await audit(
        tx,
        owner.a.userId,
        owner.kind === "store" ? owner.a.storeId : null,
        "promotion.banner",
        id,
        { bannerId: before.bannerId, status: before.status },
        { bannerId, status },
      );
      return { ok: true as const, id, status };
    });
    if (!result.ok) {
      await removeImageFiles(folder, bannerId, image.format);
      return result;
    }
    const prev = old as { bannerId: string | null; bannerFormat: string | null } | null;
    if (prev?.bannerId && prev.bannerFormat) await removeImageFiles(folder, prev.bannerId, prev.bannerFormat);
    return result;
  } catch (error) {
    await removeImageFiles(folder, bannerId, image.format);
    if (guardHit(error) === "forbidden") return FORBIDDEN;
    throw error;
  }
}

// ------------------------------------------------------------------ admin

export type AdminPromotion = PromotionRecord & { store: { id: string; name: LocalizedText; unit: string | null } | null };

async function withStores(tx: Tx, rows: Row[]): Promise<AdminPromotion[]> {
  const ids = [...new Set(rows.map((r) => r.storeId).filter((s): s is string => Boolean(s)))];
  const stores = ids.length ? await tx.store.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, unit: true } }) : [];
  const byId = new Map(stores.map((s) => [s.id, { ...s, name: s.name as LocalizedText }]));
  return rows.map((r) => ({ ...record(r), store: r.storeId ? (byId.get(r.storeId) ?? null) : null }));
}

/** Every promotion, newest end first. Null = not allowed. */
export async function listPromotions(a: Actor, limit = 300): Promise<AdminPromotion[] | null> {
  if (!canPromotions(a.access, "view")) return null;
  return withDbContext(staffCtx(a), async (tx) => {
    const rows = await tx.promotion.findMany({ select: promotionSelect, orderBy: [{ endsAt: "desc" }, { createdAt: "desc" }], take: limit });
    return withStores(tx, rows);
  });
}

export async function getPromotion(a: Actor, id: unknown): Promise<AdminPromotion | null> {
  if (!canPromotions(a.access, "view") || !isId(id)) return null;
  return withDbContext(staffCtx(a), async (tx) => {
    const row = await tx.promotion.findUnique({ where: { id }, select: promotionSelect });
    return row ? (await withStores(tx, [row]))[0] : null;
  });
}

/** Published products of published stores, for a mall campaign. */
export async function listCampaignProductOptions(a: Actor) {
  if (!canPromotions(a.access, "view")) return [];
  return withDbContext(staffCtx(a), async (tx) => {
    const rows = await tx.product.findMany({
      where: { status: "published", store: { status: "published" } },
      select: { id: true, name: true, priceUzs: true, salePriceUzs: true, storeId: true },
      orderBy: [{ storeId: "asc" }, { position: "asc" }],
      take: 1000,
    });
    return rows.map((r) => ({ ...r, name: r.name as LocalizedText }));
  });
}

/** A mall campaign (no store): created and changed by staff with catalog "edit"; no review needed. */
export async function saveMallPromotion(a: Actor, id: unknown, raw: unknown, requestedRaw: unknown, now = new Date()): Promise<PromotionResult> {
  if (!canPromotions(a.access, "edit")) return FORBIDDEN;
  if (id !== null && !isId(id)) return NOT_FOUND;
  const parsed = parsePromotionInput(raw, now);
  if (!parsed.ok) return fail(parsed.errors);
  const v = parsed.value;
  const status = requestedOf(requestedRaw);
  return withDbContext(staffCtx(a), async (tx) => {
    if (v.productIds.length) {
      const ok = await tx.product.count({ where: { id: { in: v.productIds } } });
      if (ok !== v.productIds.length) return fail({ productIds: "invalid" });
    }
    if (id === null) {
      const newId = randomUUID();
      const data = { id: newId, storeId: null, title: json(v.title), terms: json(v.terms), startsAt: v.startsAt, endsAt: v.endsAt, status, createdById: a.userId };
      await tx.promotion.createMany({ data: [data] });
      await replaceProducts(tx, newId, v.productIds);
      await audit(tx, a.userId, null, "promotion.create", newId, null, snapshot(data, v.productIds));
      return { ok: true as const, id: newId, status };
    }
    const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM promotions WHERE id = ${id}::uuid AND store_id IS NULL FOR UPDATE`;
    if (!locked.length) return NOT_FOUND;
    const before = await tx.promotion.findUniqueOrThrow({ where: { id }, select: promotionSelect });
    const after = { title: json(v.title), terms: json(v.terms), startsAt: v.startsAt, endsAt: v.endsAt, status };
    await tx.promotion.update({ where: { id }, data: after, select: { id: true } });
    await replaceProducts(tx, id, v.productIds);
    await audit(tx, a.userId, null, "promotion.update", id, snapshot(before, before.products.map((p) => p.productId)), snapshot({ ...after, bannerId: before.bannerId }, v.productIds));
    return { ok: true as const, id, status };
  });
}

/** The mall takes any promotion off the site (a store's too, e.g. misleading terms). */
export async function hidePromotion(a: Actor, id: unknown): Promise<PromotionResult> {
  if (!canReview(a.access) && !canPromotions(a.access, "edit")) return FORBIDDEN;
  if (!isId(id)) return NOT_FOUND;
  return withDbContext(staffCtx(a), async (tx) => {
    const p = await tx.promotion.findUnique({ where: { id }, select: { status: true, storeId: true } });
    if (!p) return NOT_FOUND;
    // A store promotion hidden by the mall stays off until the mall approves it again.
    const data = { status: "hidden" as const, hiddenByMall: p.storeId !== null };
    await tx.promotion.update({ where: { id }, data, select: { id: true } });
    await audit(tx, a.userId, p.storeId, "promotion.hide", id, { status: p.status }, data);
    return { ok: true as const, id, status: "hidden" as const };
  });
}

/** Mall campaigns only; a store deletes its own promotions in the cabinet. Superadmin, like other deletes. */
export async function deleteMallPromotion(a: Actor, id: unknown): Promise<PromotionResult> {
  if (!canPromotions(a.access, "delete")) return FORBIDDEN;
  if (!isId(id)) return NOT_FOUND;
  const row = await withDbContext(staffCtx(a), async (tx) => {
    const p = await tx.promotion.findFirst({ where: { id, storeId: null }, select: { ...promotionSelect, bannerFormat: true } });
    if (!p) return null;
    await tx.promotion.delete({ where: { id }, select: { id: true } });
    await audit(tx, a.userId, null, "promotion.delete", id, snapshot(p, p.products.map((x) => x.productId)), null);
    return p;
  });
  if (!row) return NOT_FOUND;
  if (row.bannerId && row.bannerFormat) await removeImageFiles(MALL_FOLDER, row.bannerId, row.bannerFormat);
  return { ok: true, id: row.id };
}

// ------------------------------------------------------------ mall review

export async function listPromotionQueue(a: Actor, limit = 50): Promise<AdminPromotion[] | null> {
  if (!canReview(a.access)) return null;
  return withDbContext(staffCtx(a), async (tx) => {
    const rows = await tx.promotion.findMany({ where: { status: "pending" }, select: promotionSelect, orderBy: { updatedAt: "asc" }, take: limit });
    return withStores(tx, rows);
  });
}

export async function countPromotionQueue(a: Actor): Promise<number> {
  if (!canReview(a.access)) return 0;
  return withDbContext(staffCtx(a), (tx) => tx.promotion.count({ where: { status: "pending" } }));
}

/**
 * `seen` is the updatedAt the reviewer looked at: if the store changed the
 * promotion meanwhile, the decision is refused (they must look again). A missing
 * or malformed `seen` counts as changed, as for products (moderation.ts).
 */
async function decide(a: Actor, id: unknown, seen: unknown, decision: "approve" | "reject", note?: string): Promise<PromotionResult> {
  if (!canReview(a.access)) return FORBIDDEN;
  if (!isId(id)) return NOT_FOUND;
  return withDbContext(staffCtx(a), async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM promotions WHERE id = ${id}::uuid FOR UPDATE`;
    if (!locked.length) return NOT_FOUND;
    const p = await tx.promotion.findUniqueOrThrow({ where: { id }, select: { status: true, storeId: true, reviewNote: true, updatedAt: true } });
    if (p.status !== "pending") return fail({ _form: "notPending" });
    if (typeof seen !== "string" || seen !== p.updatedAt.toISOString()) return fail({ _form: "reviewChanged" });
    const after = decision === "approve" ? { status: "published" as const, reviewNote: null, hiddenByMall: false } : { status: "draft" as const, reviewNote: note! };
    await tx.promotion.update({ where: { id }, data: after, select: { id: true } });
    await audit(
      tx,
      a.userId,
      p.storeId,
      decision === "approve" ? "promotion.review.approve" : "promotion.review.reject",
      id,
      { status: p.status, reviewNote: p.reviewNote },
      after,
    );
    return { ok: true as const, id, status: after.status };
  });
}

export function approvePromotion(a: Actor, id: unknown, seen: unknown): Promise<PromotionResult> {
  return decide(a, id, seen, "approve");
}

export async function rejectPromotion(a: Actor, id: unknown, rawNote: unknown, seen: unknown): Promise<PromotionResult> {
  if (!canReview(a.access)) return FORBIDDEN;
  const parsed = parseReviewNote(rawNote);
  if (!parsed.ok) return fail({ note: parsed.error });
  return decide(a, id, seen, "reject", parsed.note);
}

// ------------------------------------------------------------------- site

export type LivePromotion = {
  id: string;
  title: LocalizedText;
  terms: LocalizedText;
  startsAt: Date;
  endsAt: Date;
  bannerId: string | null;
  bannerWidths: number[];
  /** floor: null = the store is not on the published map (no route either). */
  store: { slug: string; name: LocalizedText; unit: string | null; floor: number | null } | null;
  productCount: number;
};

const liveSelect = {
  id: true,
  storeId: true,
  title: true,
  terms: true,
  startsAt: true,
  endsAt: true,
  bannerId: true,
  bannerWidths: true,
  _count: { select: { products: true } },
} satisfies Prisma.PromotionSelect;

/**
 * Promotions a visitor may see right now. RLS already hides drafts, pending,
 * hidden, not-yet-started and ended ones; the where clause says the same so the
 * index is used and the intent is readable here.
 */
export async function listLivePromotions(opts: { storeId?: string; limit?: number } = {}): Promise<LivePromotion[]> {
  return withPublicDb(async (tx) => {
    const now = new Date();
    const rows = await tx.promotion.findMany({
      where: { status: "published", startsAt: { lte: now }, endsAt: { gt: now }, ...(opts.storeId ? { storeId: opts.storeId } : {}) },
      select: liveSelect,
      // Mall campaigns first, then the ones ending soonest.
      orderBy: [{ storeId: { sort: "asc", nulls: "first" } }, { endsAt: "asc" }],
      take: opts.limit ?? 60,
    });
    const ids = [...new Set(rows.map((r) => r.storeId).filter((s): s is string => Boolean(s)))];
    const stores = ids.length ? await tx.store.findMany({ where: { id: { in: ids } }, select: { id: true, slug: true, name: true, unit: true } }) : [];
    const floors = await floorLevels(tx, ids);
    const byId = new Map(stores.map((s) => [s.id, { slug: s.slug, name: s.name as LocalizedText, unit: s.unit, floor: floors.get(s.id) ?? null }]));
    return rows.map((r) => ({
      id: r.id,
      title: r.title as LocalizedText,
      terms: (r.terms ?? {}) as LocalizedText,
      startsAt: r.startsAt,
      endsAt: r.endsAt,
      bannerId: r.bannerId,
      bannerWidths: r.bannerWidths,
      store: r.storeId ? (byId.get(r.storeId) ?? null) : null,
      productCount: r._count.products,
    }));
  });
}

/** One live promotion with its published products; null when it is not live. */
export async function getLivePromotion(id: unknown) {
  if (!isId(id)) return null;
  return withPublicDb(async (tx) => {
    const now = new Date();
    const p = await tx.promotion.findFirst({ where: { id, status: "published", startsAt: { lte: now }, endsAt: { gt: now } }, select: liveSelect });
    if (!p) return null;
    const links = await tx.promotionProduct.findMany({ where: { promotionId: id }, select: { productId: true } });
    // products RLS: only published products of published stores come back.
    const products = links.length
      ? await tx.product.findMany({
          where: { id: { in: links.map((l) => l.productId) }, status: "published" },
          select: {
            id: true,
            name: true,
            priceUzs: true,
            salePriceUzs: true,
            inStock: true,
            storeId: true,
            images: { select: { id: true, widths: true, width: true, height: true }, orderBy: [{ position: "asc" }, { createdAt: "asc" }], take: 1 },
          },
          take: 200,
        })
      : [];
    const storeIds = [...new Set([p.storeId, ...products.map((x) => x.storeId)].filter((s): s is string => Boolean(s)))];
    const stores = storeIds.length ? await tx.store.findMany({ where: { id: { in: storeIds } }, select: { id: true, slug: true, name: true, unit: true } }) : [];
    const floors = await floorLevels(tx, storeIds);
    const byId = new Map(stores.map((s) => [s.id, { slug: s.slug, name: s.name as LocalizedText, unit: s.unit, floor: floors.get(s.id) ?? null }]));
    return {
      id: p.id,
      title: p.title as LocalizedText,
      terms: (p.terms ?? {}) as LocalizedText,
      startsAt: p.startsAt,
      endsAt: p.endsAt,
      bannerId: p.bannerId,
      bannerWidths: p.bannerWidths,
      store: p.storeId ? (byId.get(p.storeId) ?? null) : null,
      products: products
        .filter((x) => byId.has(x.storeId))
        .map((x) => ({ ...x, name: x.name as LocalizedText, store: byId.get(x.storeId)! })),
    };
  });
}
