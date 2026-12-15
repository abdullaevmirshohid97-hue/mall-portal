import "server-only";
// Store interior photos (Stage 3; PRD F51). Cabinet side: list, upload, delete,
// move to first place. Mall side: review queue, approve, send back with a reason.
// Same shape as products: permission -> checks -> one transaction with the RLS
// context -> audit row. The database repeats the review and limit rules in the
// store_photos_guard trigger, so a bug here cannot publish or overfill.
import { randomUUID } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import type { FieldErrors, LocalizedText } from "@/lib/catalog";
import { MAX_STORE_PHOTOS } from "@/lib/images";
import { parseReviewNote } from "@/lib/moderation";
import { canCatalog } from "@/lib/permissions";
import { infoEditable } from "@/lib/store-perms";
import type { Actor } from "./catalog";
import { withDbContext } from "./db";
import { inspectImage, mediaQueueLength, removeImageFiles, writeImageFiles } from "./media";
import type { TenantContext } from "./tenant";

/** Same queue cap as product photos: say "busy" instead of piling work up. */
const MAX_MEDIA_QUEUE = 8;

export type PhotoStatus = "pending" | "published" | "rejected";
export type StorePhotoRecord = {
  id: string;
  status: PhotoStatus;
  reviewNote: string | null;
  position: number;
  width: number;
  height: number;
  widths: number[];
  updatedAt: Date;
};
export type PhotoResult = { ok: true; id: string; status?: PhotoStatus } | { ok: false; errors: FieldErrors };

/** The cabinet actor for photos: the store's own card, so the "edit info" switch (F29) decides. */
export type PhotoActor = { userId: string; storeId: string; canEditInfo: boolean; requiresReview: boolean };

/** Build it only from getTenant() (membership and permissions read from the DB). */
export function photoActor(t: TenantContext): PhotoActor | null {
  return t.store
    ? { userId: t.session.userId, storeId: t.store.id, canEditInfo: infoEditable(t.perms), requiresReview: t.requiresReview }
    : null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const fail = (errors: FieldErrors): PhotoResult => ({ ok: false, errors });
const FORBIDDEN = fail({ _form: "forbidden" });
const NOT_FOUND = fail({ _form: "notFound" });
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;

type Tx = Parameters<Parameters<typeof withDbContext>[1]>[0];
const tenantCtx = (a: PhotoActor) => ({ userId: a.userId, storeIds: [a.storeId], isMallStaff: false });
const staffCtx = (a: Actor) => ({ userId: a.userId, storeIds: [], isMallStaff: true });

const photoSelect = {
  id: true,
  status: true,
  reviewNote: true,
  position: true,
  width: true,
  height: true,
  widths: true,
  updatedAt: true,
} satisfies Prisma.StorePhotoSelect;

async function audit(tx: Tx, actorId: string, storeId: string, action: string, entityId: string, before: unknown, after: unknown) {
  await tx.auditLog.create({
    data: {
      actorId,
      actorKind: "staff",
      action,
      entity: "store_photo",
      entityId,
      storeId,
      before: before === null ? Prisma.DbNull : json(before),
      after: after === null ? Prisma.DbNull : json(after),
    },
  });
}

/** Serializes uploads of one store, so two parallel ones cannot both pass the limit. */
async function lockStorePhotos(tx: Tx, storeId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('store_photos'), hashtext(${storeId}))`;
}

function guardHit(error: unknown): "review" | "limit" | null {
  const text = error instanceof Error ? `${error.message} ${String((error as { cause?: unknown }).cause ?? "")}` : "";
  if (/needs mall review/.test(text)) return "review";
  if (/at most 6 photos/.test(text)) return "limit";
  return null;
}

// ---------------------------------------------------------------- cabinet

/** Every photo of the tenant's store, in the order customers see them (rejected ones too, with the reason). */
export async function listStorePhotos(a: PhotoActor): Promise<StorePhotoRecord[]> {
  return withDbContext(tenantCtx(a), (tx) =>
    tx.storePhoto.findMany({
      where: { storeId: a.storeId },
      select: photoSelect,
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    }),
  );
}

/**
 * One photo per call. Order: check -> write files -> DB row in a transaction;
 * if the DB step fails, the files are removed again so nothing is orphaned.
 * Under review the photo waits ("pending"); a trusted store's photo is live at once.
 */
export async function addStorePhoto(a: PhotoActor, file: Blob | Buffer | unknown): Promise<PhotoResult> {
  if (!a.canEditInfo) return FORBIDDEN;
  let buffer: Buffer;
  if (Buffer.isBuffer(file)) buffer = file;
  else if (file instanceof Blob) buffer = Buffer.from(await file.arrayBuffer());
  else return fail({ image: "imageMissing" });
  if (buffer.byteLength === 0) return fail({ image: "imageMissing" });
  if (mediaQueueLength() >= MAX_MEDIA_QUEUE) return fail({ image: "imageBusy" });
  const inspected = await inspectImage(buffer);
  if (!inspected.ok) return fail({ image: inspected.error });

  // Cheap pre-check before the slow resize; repeated under the lock below.
  const count = await withDbContext(tenantCtx(a), (tx) => tx.storePhoto.count({ where: { storeId: a.storeId } }));
  if (count >= MAX_STORE_PHOTOS) return fail({ image: "photoLimit" });

  const photoId = randomUUID();
  const image = inspected.image;
  const status: PhotoStatus = a.requiresReview ? "pending" : "published";
  try {
    await writeImageFiles(a.storeId, photoId, buffer, image);
    return await withDbContext(tenantCtx(a), async (tx) => {
      await lockStorePhotos(tx, a.storeId);
      const agg = await tx.storePhoto.aggregate({ where: { storeId: a.storeId }, _count: true, _max: { position: true } });
      if (agg._count >= MAX_STORE_PHOTOS) throw new PhotoRejected(fail({ image: "photoLimit" }));
      const row = {
        id: photoId,
        storeId: a.storeId,
        status,
        position: (agg._max.position ?? 0) + 10,
        width: image.width,
        height: image.height,
        bytes: image.bytes,
        format: image.format,
        widths: image.widths,
      };
      await tx.storePhoto.create({ data: row });
      await audit(tx, a.userId, a.storeId, "store.photo.add", photoId, null, row);
      return { ok: true as const, id: photoId, status };
    });
  } catch (error) {
    await removeImageFiles(a.storeId, photoId, image.format);
    if (error instanceof PhotoRejected) return error.result;
    const hit = guardHit(error);
    if (hit === "review") return fail({ _form: "reviewChanged" });
    if (hit === "limit") return fail({ image: "photoLimit" });
    throw error;
  }
}

class PhotoRejected extends Error {
  constructor(readonly result: PhotoResult) {
    super("photo rejected");
  }
}

/** Taking a photo off the site needs no review (any status). */
export async function deleteStorePhoto(a: PhotoActor, photoId: unknown): Promise<PhotoResult> {
  if (!a.canEditInfo) return FORBIDDEN;
  if (!isId(photoId)) return NOT_FOUND;
  const row = await withDbContext(tenantCtx(a), async (tx) => {
    const photo = await tx.storePhoto.findFirst({ where: { id: photoId, storeId: a.storeId } });
    if (!photo) return null;
    await tx.storePhoto.delete({ where: { id: photoId } });
    await audit(tx, a.userId, a.storeId, "store.photo.delete", photoId, photo, null);
    return photo;
  });
  if (!row) return NOT_FOUND;
  await removeImageFiles(row.storeId, row.id, row.format);
  return { ok: true, id: row.id };
}

/** Moves this photo to the first place (the one the map panel shows first). Order needs no review. */
export async function moveStorePhotoFirst(a: PhotoActor, photoId: unknown): Promise<PhotoResult> {
  if (!a.canEditInfo) return FORBIDDEN;
  if (!isId(photoId)) return NOT_FOUND;
  return withDbContext(tenantCtx(a), async (tx) => {
    await lockStorePhotos(tx, a.storeId);
    const all = await tx.storePhoto.findMany({
      where: { storeId: a.storeId },
      select: { id: true },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    });
    if (!all.some((p) => p.id === photoId)) return NOT_FOUND;
    if (all[0].id === photoId) return { ok: true as const, id: photoId };
    const order = [photoId, ...all.map((p) => p.id).filter((id) => id !== photoId)];
    for (const [i, id] of order.entries()) await tx.storePhoto.update({ where: { id }, data: { position: (i + 1) * 10 } });
    await audit(tx, a.userId, a.storeId, "store.photo.first", photoId, all.map((p) => p.id), order);
    return { ok: true as const, id: photoId };
  });
}

// ------------------------------------------------------------ mall review

/** Reviewing changes what customers see: the same right as reviewing products. */
const mayReview = (a: Actor) => canCatalog(a.role, "edit");

export type PhotoQueueItem = StorePhotoRecord & { store: { id: string; name: LocalizedText; unit: string | null } };

/** Oldest first. Null = not allowed. */
export async function listPhotoQueue(a: Actor, limit = 50): Promise<PhotoQueueItem[] | null> {
  if (!mayReview(a)) return null;
  return withDbContext(staffCtx(a), async (tx) => {
    const rows = await tx.storePhoto.findMany({
      where: { status: "pending" },
      select: { ...photoSelect, storeId: true },
      orderBy: { updatedAt: "asc" },
      take: limit,
    });
    const stores = await tx.store.findMany({
      where: { id: { in: [...new Set(rows.map((r) => r.storeId))] } },
      select: { id: true, name: true, unit: true },
    });
    const byId = new Map(stores.map((s) => [s.id, { ...s, name: s.name as LocalizedText }]));
    return rows.map(({ storeId, ...r }) => ({ ...r, store: byId.get(storeId) ?? { id: storeId, name: {}, unit: null } }));
  });
}

export async function countPhotoQueue(a: Actor): Promise<number> {
  if (!mayReview(a)) return 0;
  return withDbContext(staffCtx(a), (tx) => tx.storePhoto.count({ where: { status: "pending" } }));
}

/** A photo's file never changes after upload, so "still pending" is the only check needed. */
async function decidePhoto(a: Actor, id: unknown, decision: "approve" | "reject", note?: string): Promise<PhotoResult> {
  if (!mayReview(a)) return FORBIDDEN;
  if (!isId(id)) return NOT_FOUND;
  return withDbContext(staffCtx(a), async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM store_photos WHERE id = ${id}::uuid FOR UPDATE`;
    if (!locked.length) return NOT_FOUND;
    const p = await tx.storePhoto.findUniqueOrThrow({ where: { id }, select: { status: true, storeId: true, reviewNote: true } });
    if (p.status !== "pending") return fail({ _form: "notPending" });
    const after =
      decision === "approve" ? { status: "published" as const, reviewNote: null } : { status: "rejected" as const, reviewNote: note! };
    await tx.storePhoto.update({ where: { id }, data: after });
    await audit(
      tx,
      a.userId,
      p.storeId,
      decision === "approve" ? "store.photo.review.approve" : "store.photo.review.reject",
      id,
      { status: p.status, reviewNote: p.reviewNote },
      after,
    );
    return { ok: true as const, id, status: after.status };
  });
}

export function approveStorePhoto(a: Actor, id: unknown): Promise<PhotoResult> {
  return decidePhoto(a, id, "approve");
}

/** Refused with the reason; the store sees it in the cabinet and deletes or replaces the photo. */
export async function rejectStorePhoto(a: Actor, id: unknown, rawNote: unknown): Promise<PhotoResult> {
  if (!mayReview(a)) return FORBIDDEN;
  const parsed = parseReviewNote(rawNote);
  if (!parsed.ok) return fail({ note: parsed.error });
  return decidePhoto(a, id, "reject", parsed.note);
}
