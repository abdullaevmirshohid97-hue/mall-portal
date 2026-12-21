import "server-only";
// Store products in the cabinet (Stage 2B; PRD F21, F38, F39).
// Same shape as the admin catalog: permission -> validation -> one transaction
// with the RLS context (the tenant's own store only) and an audit_log row.
// The actor comes from getTenant() (session + membership read from the DB).
import { randomUUID } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import type { FieldErrors, LocalizedText } from "@/lib/catalog";
import { MAX_IMAGES_PER_PRODUCT } from "@/lib/images";
import {
  parseProductInput,
  productPublishGaps,
  productSearchText,
  reorderPositions,
  type ProductStatus,
  type PublishGap,
} from "@/lib/products";
import { contentChanged, nextStatus, type ReviewStatus } from "@/lib/moderation";
import { matchesWords, queryWords, searchKeyOf } from "@/lib/search";
import { withDbContext } from "./db";
import { inspectImage, mediaQueueLength, removeImageFiles, writeImageFiles } from "./media";

/** Photos allowed to wait for a resize slot; more get "busy, try again". */
const MAX_MEDIA_QUEUE = 8;
import type { TenantActor } from "./tenant";

export type ProductResult =
  | { ok: true; id: string; status?: ReviewStatus }
  | { ok: false; errors: FieldErrors; gaps?: PublishGap[] };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** True only for a real UUID string (a client can send arrays or objects to an action). */
const isId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const fail = (errors: FieldErrors, gaps?: PublishGap[]): ProductResult => ({ ok: false, errors, gaps });
const FORBIDDEN = fail({ _form: "forbidden" });
const NOT_FOUND = fail({ _form: "notFound" });

type Tx = Parameters<Parameters<typeof withDbContext>[1]>[0];

const ctx = (a: TenantActor) => ({ userId: a.userId, storeIds: [a.storeId], isMallStaff: false });
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;

async function audit(tx: Tx, a: TenantActor, action: string, entityId: string, before: unknown, after: unknown) {
  await tx.auditLog.create({
    data: {
      actorId: a.userId,
      actorKind: "staff",
      action,
      entity: "product",
      entityId,
      storeId: a.storeId,
      before: before === null ? Prisma.DbNull : json(before),
      after: after === null ? Prisma.DbNull : json(after),
    },
  });
}

// ------------------------------------------------------------------ reads

const imageSelect = { id: true, position: true, width: true, height: true, widths: true } satisfies Prisma.ProductImageSelect;

const productSelect = {
  id: true,
  name: true,
  description: true,
  priceUzs: true,
  salePriceUzs: true,
  mxik: true,
  packageCode: true,
  vatPercent: true,
  categoryId: true,
  inStock: true,
  trackStock: true,
  status: true,
  reviewNote: true,
  position: true,
  updatedAt: true,
  images: { select: imageSelect, orderBy: [{ position: "asc" }, { createdAt: "asc" }] },
} satisfies Prisma.ProductSelect;

export type ProductRecord = Omit<Prisma.ProductGetPayload<{ select: typeof productSelect }>, "name" | "description"> & {
  name: LocalizedText;
  description: LocalizedText;
};
export type ProductImageRecord = ProductRecord["images"][number];

const asRecord = (p: Prisma.ProductGetPayload<{ select: typeof productSelect }>): ProductRecord => ({
  ...p,
  name: p.name as LocalizedText,
  description: (p.description ?? {}) as LocalizedText,
});

/** Every product of the tenant's store in the order the customer sees them. */
export async function listProducts(a: TenantActor, q?: string): Promise<ProductRecord[]> {
  const rows = await withDbContext(ctx(a), (tx) =>
    tx.product.findMany({
      where: { storeId: a.storeId },
      select: productSelect,
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    }),
  );
  // One store has at most a few thousand products: filtering here lets Latin,
  // Cyrillic and Russian queries match the same names (src/lib/search.ts).
  const words = queryWords(q);
  const records = rows.map(asRecord);
  return words.length ? records.filter((p) => matchesWords(searchKeyOf(p.name), words)) : records;
}

export async function getProduct(a: TenantActor, id: string): Promise<ProductRecord | null> {
  if (!isId(id)) return null;
  const row = await withDbContext(ctx(a), (tx) =>
    tx.product.findFirst({ where: { id, storeId: a.storeId }, select: productSelect }),
  );
  return row ? asRecord(row) : null;
}

/** Mall categories for the product form (read-only for tenants). */
export async function listCategoryOptions(a: TenantActor): Promise<{ id: string; name: LocalizedText }[]> {
  const rows = await withDbContext(ctx(a), (tx) =>
    tx.category.findMany({ select: { id: true, name: true }, orderBy: [{ sortOrder: "asc" }, { slug: "asc" }] }),
  );
  return rows.map((c) => ({ id: c.id, name: c.name as LocalizedText }));
}

// ----------------------------------------------------------------- writes

/**
 * Locks the product row until the transaction ends, so two requests that both
 * check "how many photos?" (publish, delete photo, add photo) run one after the other.
 * Returns false if the product is not in this store.
 */
async function lockProduct(tx: Tx, a: TenantActor, productId: string): Promise<boolean> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM products WHERE id = ${productId}::uuid AND store_id = ${a.storeId}::uuid FOR UPDATE`;
  return rows.length > 0;
}

/**
 * Before a photo of a live product changes: under review the product goes back
 * to "pending" first (the DB refuses photo changes of a live product, F9).
 * Call after lockProduct. Returns the status the product has now.
 */
async function reviewBeforePhotoChange(tx: Tx, a: TenantActor, productId: string): Promise<ReviewStatus> {
  const p = await tx.product.findUniqueOrThrow({ where: { id: productId }, select: { status: true } });
  if (p.status === "pending") {
    // Already waiting: bump updated_at so a reviewer who opened the old photos
    // cannot approve this new set without seeing it (moderation.decide compares it).
    await tx.product.update({ where: { id: productId }, data: { updatedAt: new Date() } });
    return p.status;
  }
  if (p.status !== "published" || !a.requiresReview) return p.status;
  await tx.product.update({ where: { id: productId }, data: { status: "pending", reviewNote: null } });
  await audit(tx, a, "product.review.request", productId, { status: "published" }, { status: "pending", reason: "photos" });
  return "pending";
}

/**
 * The review triggers (migration 20261214210000) refused the change: the mall
 * switched review on after this request read the store's permissions. Fails
 * closed; the store sees a message and tries again.
 */
function reviewGuardHit(error: unknown): boolean {
  const text = error instanceof Error ? `${error.message} ${String((error as { cause?: unknown }).cause ?? "")}` : "";
  return /needs? mall review/.test(text);
}

function knownError(error: unknown): FieldErrors | null {
  if (reviewGuardHit(error)) return { _form: "reviewChanged" };
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return null;
  if (error.code === "P2003") return { categoryId: "invalid" };
  return null;
}

export async function createProduct(a: TenantActor, raw: unknown): Promise<ProductResult> {
  if (!a.canEditCatalog) return FORBIDDEN;
  const parsed = parseProductInput(raw);
  if (!parsed.ok) return fail(parsed.errors);
  const v = parsed.value;
  // A new product has no photo yet, so it always starts as a draft.
  if (v.status === "published") return fail({ status: "publishBlocked" }, ["image"]);
  try {
    return await withDbContext(ctx(a), async (tx) => {
      // New products go to the top of the list: the owner just added it and wants to see it.
      const first = await tx.product.aggregate({ where: { storeId: a.storeId }, _min: { position: true } });
      const product = await tx.product.create({
        data: {
          storeId: a.storeId,
          name: json(v.name),
          description: json(v.description),
          priceUzs: v.priceUzs,
          salePriceUzs: v.salePriceUzs,
          mxik: v.mxik,
          packageCode: v.packageCode,
          vatPercent: v.vatPercent,
          categoryId: v.categoryId,
          inStock: v.inStock,
          status: v.status,
          position: (first._min.position ?? 10) - 10,
          searchText: productSearchText(v.name),
        },
        select: { id: true },
      });
      await audit(tx, a, "product.create", product.id, null, v);
      return { ok: true as const, id: product.id };
    });
  } catch (error) {
    const known = knownError(error);
    if (known) return fail(known);
    throw error;
  }
}

export async function updateProduct(a: TenantActor, id: string, raw: unknown): Promise<ProductResult> {
  if (!a.canEditCatalog) return FORBIDDEN;
  if (!isId(id)) return NOT_FOUND;
  const parsed = parseProductInput(raw);
  if (!parsed.ok) return fail(parsed.errors);
  const v = parsed.value;
  try {
    return await withDbContext(ctx(a), async (tx) => {
      if (!(await lockProduct(tx, a, id))) return NOT_FOUND;
      const before = await tx.product.findFirst({
        where: { id, storeId: a.storeId },
        select: { ...productSelect, _count: { select: { images: true } } },
      });
      if (!before) return NOT_FOUND;
      if (v.status === "published") {
        const gaps = productPublishGaps({ name: v.name, priceUzs: v.priceUzs, imageCount: before._count.images });
        if (gaps.length) return fail({ status: "publishBlocked" }, gaps);
      }
      const changed = contentChanged(
        { name: before.name, description: before.description, categoryId: before.categoryId, mxik: before.mxik },
        { name: v.name, description: v.description, categoryId: v.categoryId, mxik: v.mxik },
      );
      const status = nextStatus({ requested: v.status, before: before.status, requiresReview: a.requiresReview, changed });
      await tx.product.update({
        where: { id },
        data: {
          name: json(v.name),
          description: json(v.description),
          priceUzs: v.priceUzs,
          salePriceUzs: v.salePriceUzs,
          mxik: v.mxik,
          packageCode: v.packageCode,
          vatPercent: v.vatPercent,
          categoryId: v.categoryId,
          inStock: v.inStock,
          status,
          // Sent (again) for review: the old rejection reason no longer applies.
          ...(status === "pending" && before.status !== "pending" ? { reviewNote: null } : {}),
          searchText: productSearchText(v.name),
        },
      });
      const { images: _images, _count, ...plain } = before;
      await audit(tx, a, "product.update", id, plain, { ...v, status });
      return { ok: true as const, id, status };
    });
  } catch (error) {
    const known = knownError(error);
    if (known) return fail(known);
    throw error;
  }
}

/** Deletes the product and its photo files. Returns the image ids that were removed. */
export async function deleteProduct(a: TenantActor, id: string): Promise<ProductResult> {
  if (!a.canEditCatalog) return FORBIDDEN;
  if (!isId(id)) return NOT_FOUND;
  const removed = await withDbContext(ctx(a), async (tx) => {
    const before = await tx.product.findFirst({
      where: { id, storeId: a.storeId },
      select: { ...productSelect, images: { select: { id: true, format: true, storeId: true } } },
    });
    if (!before) return null;
    // Stock history outlives the product (Stage 9): archive it instead of deleting.
    if (await tx.stockMovement.findFirst({ where: { storeId: a.storeId, variant: { productId: id } }, select: { id: true } })) return "hasStock" as const;
    await tx.product.delete({ where: { id } });
    await audit(tx, a, "product.delete", id, before, null);
    return before.images;
  });
  if (!removed) return NOT_FOUND;
  if (removed === "hasStock") return fail({ _form: "hasStock" });
  // Files go only after the DB commit: a failed delete must not lose photos.
  for (const img of removed) await removeImageFiles(img.storeId, img.id, img.format);
  return { ok: true, id };
}

/** Saves the order after drag-and-drop (F39). Ids of other stores are ignored. */
export async function reorderProducts(a: TenantActor, orderedIds: unknown): Promise<ProductResult> {
  if (!a.canEditCatalog) return FORBIDDEN;
  if (!Array.isArray(orderedIds) || orderedIds.length > 5000 || !orderedIds.every((x) => typeof x === "string")) {
    return fail({ _form: "invalid" });
  }
  return withDbContext(ctx(a), async (tx) => {
    const rows = await tx.product.findMany({
      where: { storeId: a.storeId },
      select: { id: true, position: true },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    });
    const next = reorderPositions(rows.map((r) => r.id), orderedIds as string[]);
    const changed = rows.filter((r) => next.get(r.id) !== r.position);
    for (const r of changed) await tx.product.update({ where: { id: r.id }, data: { position: next.get(r.id)! } });
    if (changed.length) {
      await tx.auditLog.create({
        data: {
          actorId: a.userId,
          actorKind: "staff",
          action: "product.reorder",
          entity: "store",
          entityId: a.storeId,
          storeId: a.storeId,
          before: json(rows.map((r) => r.id)),
          after: json([...next.keys()]),
        },
      });
    }
    return { ok: true as const, id: a.storeId };
  });
}

// ----------------------------------------------------------------- images

/**
 * One photo per call (the browser sends them one by one with a progress bar).
 * Order: check -> write files -> DB row in a transaction; if the DB step fails,
 * the files are removed again so nothing is left orphaned.
 */
export async function addProductImage(a: TenantActor, productId: string, file: Blob | Buffer | unknown): Promise<ProductResult> {
  if (!a.canEditCatalog) return FORBIDDEN;
  if (!isId(productId)) return NOT_FOUND;
  let buffer: Buffer;
  if (Buffer.isBuffer(file)) buffer = file;
  else if (file instanceof Blob) buffer = Buffer.from(await file.arrayBuffer());
  else return fail({ image: "imageMissing" });
  if (buffer.byteLength === 0) return fail({ image: "imageMissing" });
  // Server busy resizing other photos: say so now instead of queueing without limit.
  if (mediaQueueLength() >= MAX_MEDIA_QUEUE) return fail({ image: "imageBusy" });
  const inspected = await inspectImage(buffer);
  if (!inspected.ok) return fail({ image: inspected.error });

  // Cheap pre-check before the slow resize; repeated inside the transaction.
  const pre = await withDbContext(ctx(a), (tx) =>
    tx.product.findFirst({ where: { id: productId, storeId: a.storeId }, select: { _count: { select: { images: true } } } }),
  );
  if (!pre) return NOT_FOUND;
  if (pre._count.images >= MAX_IMAGES_PER_PRODUCT) return fail({ image: "imageLimit" });

  const imageId = randomUUID();
  const image = inspected.image;
  try {
    await writeImageFiles(a.storeId, imageId, buffer, image);
    return await withDbContext(ctx(a), async (tx) => {
      // Two parallel uploads cannot both pass the limit.
      if (!(await lockProduct(tx, a, productId))) throw new ImageRejected(NOT_FOUND);
      const agg = await tx.productImage.aggregate({ where: { productId }, _count: true, _max: { position: true } });
      if (agg._count >= MAX_IMAGES_PER_PRODUCT) throw new ImageRejected(fail({ image: "imageLimit" }));
      await reviewBeforePhotoChange(tx, a, productId);
      const row = {
        id: imageId,
        productId,
        storeId: a.storeId,
        position: (agg._max.position ?? 0) + 10,
        width: image.width,
        height: image.height,
        bytes: image.bytes,
        format: image.format,
        widths: image.widths,
      };
      await tx.productImage.create({ data: row });
      await audit(tx, a, "product.image.add", productId, null, row);
      return { ok: true as const, id: imageId };
    });
  } catch (error) {
    await removeImageFiles(a.storeId, imageId, image.format);
    if (error instanceof ImageRejected) return error.result;
    if (reviewGuardHit(error)) return fail({ _form: "reviewChanged" });
    throw error;
  }
}

class ImageRejected extends Error {
  constructor(readonly result: ProductResult) {
    super("image rejected");
  }
}

export async function deleteProductImage(a: TenantActor, imageId: string): Promise<ProductResult> {
  if (!a.canEditCatalog) return FORBIDDEN;
  if (!isId(imageId)) return NOT_FOUND;
  const result = await withDbContext(ctx(a), async (tx) => {
    const img = await tx.productImage.findFirst({ where: { id: imageId, storeId: a.storeId } });
    if (!img) return null;
    if (!(await lockProduct(tx, a, img.productId))) return null;
    // A published product must keep at least one photo (publish rule, #56).
    const product = await tx.product.findUniqueOrThrow({
      where: { id: img.productId },
      select: { status: true, _count: { select: { images: true } } },
    });
    if (product.status === "published" && product._count.images <= 1) return "lastPhoto" as const;
    await reviewBeforePhotoChange(tx, a, img.productId);
    await tx.productImage.delete({ where: { id: imageId } });
    await audit(tx, a, "product.image.delete", img.productId, img, null);
    return img;
  }).catch((error: unknown) => {
    if (reviewGuardHit(error)) return "reviewChanged" as const;
    throw error;
  });
  if (!result) return NOT_FOUND;
  if (result === "reviewChanged") return fail({ _form: "reviewChanged" });
  if (result === "lastPhoto") return fail({ image: "lastPhoto" });
  await removeImageFiles(result.storeId, result.id, result.format);
  return { ok: true, id: result.productId };
}

/** Makes this photo the first one (the cover customers see in the list). */
export async function setProductCover(a: TenantActor, imageId: string): Promise<ProductResult> {
  if (!a.canEditCatalog) return FORBIDDEN;
  if (!isId(imageId)) return NOT_FOUND;
  return withDbContext(ctx(a), async (tx) => {
    const img = await tx.productImage.findFirst({ where: { id: imageId, storeId: a.storeId }, select: { productId: true } });
    if (!img) return NOT_FOUND;
    if (!(await lockProduct(tx, a, img.productId))) return NOT_FOUND;
    const all = await tx.productImage.findMany({
      where: { productId: img.productId },
      select: { id: true },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    });
    // Already the cover: nothing changes, so the product must not go back to review.
    if (all[0]?.id === imageId) return { ok: true as const, id: img.productId };
    await reviewBeforePhotoChange(tx, a, img.productId);
    const order = [imageId, ...all.map((i) => i.id).filter((id) => id !== imageId)];
    for (const [i, id] of order.entries()) await tx.productImage.update({ where: { id }, data: { position: (i + 1) * 10 } });
    await audit(tx, a, "product.image.cover", img.productId, all.map((i) => i.id), order);
    return { ok: true as const, id: img.productId };
  }).catch((error: unknown): ProductResult => {
    if (reviewGuardHit(error)) return fail({ _form: "reviewChanged" });
    throw error;
  });
}

export type { ProductStatus };
