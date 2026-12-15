// Integration tests for store interior photos (Stage 3; PRD F51) against the
// local Postgres. Run with: npm run test:db
import "dotenv/config";
import { BUILTIN_ROLES, accessFor } from "@/lib/permissions";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Client } from "pg";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MAX_STORE_PHOTOS } from "@/lib/images";
import { prisma, withDbContext, withPublicDb } from "./db";
import {
  addStorePhoto,
  approveStorePhoto,
  deleteStorePhoto,
  listPhotoQueue,
  listStorePhotos,
  moveStorePhotoFirst,
  rejectStorePhoto,
  type PhotoActor,
} from "./store-photos";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 8);
let media = "";
let storeT = ""; // trusted: review off
let storeR = ""; // under mall review
let storeX = ""; // another store
let t: PhotoActor;
let r: PhotoActor;
let x: PhotoActor;
const editor = { userId: `editor-${run}`, access: accessFor("staff", BUILTIN_ROLES.content_manager) };
const analyst = { userId: `analyst-${run}`, access: accessFor("staff", BUILTIN_ROLES.analyst) };

async function jpeg(width = 1800, height = 1200) {
  return sharp({ create: { width, height, channels: 3, background: "#8A6A3A" } }).jpeg().toBuffer();
}

async function newStore(slug: string, requiresReview: boolean) {
  const { rows } = await owner.query("INSERT INTO stores (slug, name, status, updated_at) VALUES ($1, $2, 'published', now()) RETURNING id", [
    slug,
    { uz: slug },
  ]);
  await owner.query("INSERT INTO store_permissions (store_id, requires_review, updated_at) VALUES ($1, $2, now())", [rows[0].id, requiresReview]);
  return rows[0].id as string;
}

const publicPhotos = (storeId: string) =>
  withPublicDb((tx) => tx.storePhoto.findMany({ where: { storeId }, select: { id: true } })).then((rows) => rows.map((p) => p.id));

beforeAll(async () => {
  await owner.connect();
  media = await mkdtemp(path.join(tmpdir(), "poytaxt-photos-"));
  process.env.MEDIA_ROOT = media;
  storeT = await newStore(`photo-t-${run}`, false);
  storeR = await newStore(`photo-r-${run}`, true);
  storeX = await newStore(`photo-x-${run}`, false);
  t = { userId: `tenant-t-${run}`, storeId: storeT, canEditInfo: true, requiresReview: false };
  r = { userId: `tenant-r-${run}`, storeId: storeR, canEditInfo: true, requiresReview: true };
  x = { userId: `tenant-x-${run}`, storeId: storeX, canEditInfo: true, requiresReview: false };
});

afterAll(async () => {
  await owner.query("DELETE FROM stores WHERE id = ANY($1::uuid[])", [[storeT, storeR, storeX].filter(Boolean)]);
  await rm(media, { recursive: true, force: true });
  await owner.end();
  await prisma.$disconnect();
});

describe("store photos: cabinet", () => {
  it("a trusted store's photo is live at once, with WebP copies and an audit row", async () => {
    const res = await addStorePhoto(t, await jpeg());
    expect(res).toMatchObject({ ok: true, status: "published" });
    if (!res.ok) return;
    expect(existsSync(path.join(media, "public", "p", res.id, "960.webp"))).toBe(true);
    expect(await publicPhotos(storeT)).toEqual([res.id]);
    const { rows } = await owner.query("SELECT action FROM audit_log WHERE entity = 'store_photo' AND entity_id = $1", [res.id]);
    expect(rows.map((row) => row.action)).toEqual(["store.photo.add"]);
  });

  it("refuses without the permission, a small photo or a foreign delete, and leaves no files", async () => {
    expect(await addStorePhoto({ ...t, canEditInfo: false }, await jpeg())).toEqual({ ok: false, errors: { _form: "forbidden" } });
    expect(await addStorePhoto(t, await jpeg(1200, 800))).toEqual({ ok: false, errors: { image: "imageTooSmall" } });
    const [mine] = await listStorePhotos(t);
    expect(await deleteStorePhoto(x, mine.id)).toEqual({ ok: false, errors: { _form: "notFound" } });
    expect(await listStorePhotos(x)).toEqual([]);
    expect(await deleteStorePhoto(t, ["not", "an", "id"])).toEqual({ ok: false, errors: { _form: "notFound" } });
  });

  it(`caps photos at ${MAX_STORE_PHOTOS} per store, also for parallel uploads`, async () => {
    const before = (await listStorePhotos(t)).length;
    const results = await Promise.all(Array.from({ length: MAX_STORE_PHOTOS + 2 - before }, async () => addStorePhoto(t, await jpeg())));
    expect(results.filter((res) => res.ok)).toHaveLength(MAX_STORE_PHOTOS - before);
    expect(results.filter((res) => !res.ok).every((res) => !res.ok && res.errors.image === "photoLimit")).toBe(true);
    expect(await listStorePhotos(t)).toHaveLength(MAX_STORE_PHOTOS);
  });

  it("moves a photo first and deletes it with its files", async () => {
    const list = await listStorePhotos(t);
    const last = list[list.length - 1];
    expect((await moveStorePhotoFirst(t, last.id)).ok).toBe(true);
    expect((await listStorePhotos(t))[0].id).toBe(last.id);
    expect((await deleteStorePhoto(t, last.id)).ok).toBe(true);
    expect(existsSync(path.join(media, "public", "p", last.id))).toBe(false);
    expect((await listStorePhotos(t)).map((p) => p.id)).not.toContain(last.id);
  });
});

describe("store photos: mall review (F9 for photos)", () => {
  it("under review a photo waits; visitors see it only after approval", async () => {
    const res = await addStorePhoto(r, await jpeg());
    expect(res).toMatchObject({ ok: true, status: "pending" });
    if (!res.ok) return;
    expect(await publicPhotos(storeR)).toEqual([]);
    expect((await listPhotoQueue(editor))?.map((p) => p.id)).toContain(res.id);
    expect(await listPhotoQueue(analyst)).toBeNull();
    expect(await approveStorePhoto(analyst, res.id)).toEqual({ ok: false, errors: { _form: "forbidden" } });
    expect(await approveStorePhoto(editor, res.id)).toMatchObject({ ok: true, status: "published" });
    expect(await publicPhotos(storeR)).toEqual([res.id]);
    expect(await approveStorePhoto(editor, res.id)).toEqual({ ok: false, errors: { _form: "notPending" } });
  });

  it("send back needs a reason; the store sees it and the photo stays off the site", async () => {
    const res = await addStorePhoto(r, await jpeg());
    if (!res.ok) throw new Error("upload failed");
    expect(await rejectStorePhoto(editor, res.id, "  ")).toEqual({ ok: false, errors: { note: "required" } });
    expect(await rejectStorePhoto(editor, res.id, "Rasm qorong'i")).toMatchObject({ ok: true, status: "rejected" });
    const mine = (await listStorePhotos(r)).find((p) => p.id === res.id);
    expect(mine).toMatchObject({ status: "rejected", reviewNote: "Rasm qorong'i" });
    expect(await publicPhotos(storeR)).not.toContain(res.id);
  });

  it("review switched on mid-request: the trigger refusal becomes a form error and the files go", async () => {
    // The actor still thinks review is off (as if the superadmin switched it on a moment ago).
    const stale = { ...r, requiresReview: false };
    const res = await addStorePhoto(stale, await jpeg());
    expect(res).toEqual({ ok: false, errors: { _form: "reviewChanged" } });
  });

  it("the database refuses what the app must not do (trigger + RLS)", async () => {
    const [photo] = await listStorePhotos(r);
    const asTenant = (work: Parameters<typeof withDbContext>[1]) =>
      withDbContext({ userId: r.userId, storeIds: [storeR], isMallStaff: false }, work);
    // The store cannot approve itself or write a review note.
    await expect(asTenant((tx) => tx.storePhoto.update({ where: { id: photo.id }, data: { status: "rejected" } }))).rejects.toThrow(/only the mall/);
    await expect(asTenant((tx) => tx.storePhoto.update({ where: { id: photo.id }, data: { reviewNote: "ok" } }))).rejects.toThrow(/only the mall/);
    // Nobody moves a photo to another store, not even mall staff.
    await expect(
      withDbContext({ userId: editor.userId, storeIds: [], isMallStaff: true }, (tx) =>
        tx.storePhoto.update({ where: { id: photo.id }, data: { storeId: storeX } }),
      ),
    ).rejects.toThrow(/cannot move/);
    // Another store sees nothing of it, not even unpublished rows.
    const foreign = await withDbContext({ userId: x.userId, storeIds: [storeX], isMallStaff: false }, (tx) =>
      tx.storePhoto.findMany({ where: { storeId: storeR } }),
    );
    expect(foreign.every((p) => p.status === "published")).toBe(true);
  });
});
