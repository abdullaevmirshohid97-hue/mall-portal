// Integration tests for store products (Stage 2B) against the local Postgres.
// Run with: npm run test:db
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
import { MAX_IMAGES_PER_PRODUCT } from "@/lib/images";
import { prisma } from "./db";
import {
  addProductImage,
  createProduct,
  deleteProduct,
  deleteProductImage,
  getProduct,
  listProducts,
  reorderProducts,
  setProductCover,
  updateProduct,
} from "./products";
import { approveProduct, listReviewQueue, rejectProduct } from "./moderation";
import { withPublicDb } from "./db";
import type { TenantActor } from "./tenant";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 8);
let media = "";
let storeA = "";
let storeB = "";
let storeR = "";
let a: TenantActor;
let b: TenantActor;
/** Tenant of a store under mall review (F9). Stores A and B are trusted (review off). */
let r: TenantActor;
const editor = { userId: `editor-${run}`, access: accessFor("staff", BUILTIN_ROLES.content_manager) };
const analyst = { userId: `analyst-${run}`, access: accessFor("staff", BUILTIN_ROLES.analyst) };

const form = (extra: Record<string, unknown> = {}) => ({ name: { uz: `Jinsi ${run}` }, description: {}, price: "349 000", ...extra });

async function jpeg(width: number, height: number) {
  const buf = await sharp({ create: { width, height, channels: 3, background: "#1F5FBF" } }).jpeg().toBuffer();
  return new Blob([new Uint8Array(buf)], { type: "image/jpeg" });
}

async function newStore(slug: string, requiresReview: boolean, status = "draft") {
  const { rows } = await owner.query("INSERT INTO stores (slug, name, status, updated_at) VALUES ($1, $2, $3, now()) RETURNING id", [slug, { uz: slug }, status]);
  await owner.query("INSERT INTO store_permissions (store_id, requires_review, updated_at) VALUES ($1, $2, now())", [rows[0].id, requiresReview]);
  return rows[0].id as string;
}

beforeAll(async () => {
  await owner.connect();
  media = await mkdtemp(path.join(tmpdir(), "poytaxt-media-"));
  process.env.MEDIA_ROOT = media;
  storeA = await newStore(`prod-a-${run}`, false);
  storeB = await newStore(`prod-b-${run}`, false);
  storeR = await newStore(`prod-r-${run}`, true, "published");
  a = { userId: `tenant-a-${run}`, storeId: storeA, canEditCatalog: true, requiresReview: false };
  b = { userId: `tenant-b-${run}`, storeId: storeB, canEditCatalog: true, requiresReview: false };
  r = { userId: `tenant-r-${run}`, storeId: storeR, canEditCatalog: true, requiresReview: true };
});

afterAll(async () => {
  await owner.query("DELETE FROM stores WHERE id = ANY($1::uuid[])", [[storeA, storeB, storeR].filter(Boolean)]);
  await rm(media, { recursive: true, force: true });
  await owner.end();
  await prisma.$disconnect();
});

describe("products", () => {
  it("creates a draft at the top of the list and audits it", async () => {
    const first = await createProduct(a, form());
    const second = await createProduct(a, form({ name: { uz: `Ko'ylak ${run}` } }));
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    const list = await listProducts(a);
    expect(list.map((p) => p.id)).toEqual([second.id, first.id]);
    expect(list[1]).toMatchObject({ priceUzs: 349000, status: "draft", images: [] });
    const { rows } = await owner.query("SELECT action, store_id FROM audit_log WHERE entity_id = $1", [first.id]);
    expect(rows).toEqual([{ action: "product.create", store_id: storeA }]);
  });

  it("cannot publish without a photo, and says what is missing", async () => {
    expect(await createProduct(a, form({ status: "published" }))).toEqual({ ok: false, errors: { status: "publishBlocked" }, gaps: ["image"] });
    const created = await createProduct(a, form());
    if (!created.ok) throw new Error("create failed");
    expect(await updateProduct(a, created.id, form({ status: "published" }))).toMatchObject({ ok: false, gaps: ["image"] });
  });

  it("another store cannot see, edit or delete it (RLS + store filter)", async () => {
    const created = await createProduct(a, form());
    if (!created.ok) throw new Error("create failed");
    expect(await getProduct(b, created.id)).toBeNull();
    expect((await listProducts(b)).some((p) => p.id === created.id)).toBe(false);
    expect(await updateProduct(b, created.id, form({ price: "1" }))).toEqual({ ok: false, errors: { _form: "notFound" } });
    expect(await deleteProduct(b, created.id)).toEqual({ ok: false, errors: { _form: "notFound" } });
    // Even a forged actor cannot write into a store that is not in its RLS context:
    const forged = { ...b, storeId: storeA };
    await expect(
      prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT set_config('app.store_ids', ${`{${storeB}}`}, true), set_config('app.is_mall_staff', 'false', true)`;
        return tx.product.create({ data: { storeId: forged.storeId, name: { uz: "x" }, priceUzs: 1 } });
      }),
    ).rejects.toThrow();
    expect((await getProduct(a, created.id))?.priceUzs).toBe(349000);
  });

  it("respects the store permission switch", async () => {
    const off = { ...a, canEditCatalog: false };
    expect(await createProduct(off, form())).toEqual({ ok: false, errors: { _form: "forbidden" } });
  });

  it("reorders only its own products", async () => {
    const foreign = await createProduct(b, form());
    if (!foreign.ok) throw new Error("create failed");
    const before = (await listProducts(a)).map((p) => p.id);
    const wanted = [...before].reverse();
    expect((await reorderProducts(a, [foreign.id, ...wanted])).ok).toBe(true);
    expect((await listProducts(a)).map((p) => p.id)).toEqual(wanted);
    expect((await getProduct(b, foreign.id))?.position).toBe(0);
    expect(await reorderProducts(a, "nope")).toEqual({ ok: false, errors: { _form: "invalid" } });
  });
});

describe("product photos", () => {
  it("stores the photo, makes WebP sizes, then allows publishing", async () => {
    const created = await createProduct(a, form());
    if (!created.ok) throw new Error("create failed");
    const added = await addProductImage(a, created.id, await jpeg(2048, 2560));
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    const p = await getProduct(a, created.id);
    expect(p?.images).toEqual([expect.objectContaining({ id: added.id, width: 2048, height: 2560, widths: [480, 960, 1600, 2048] })]);
    expect(existsSync(path.join(media, "public", "p", added.id, "2048.webp"))).toBe(true);
    expect(existsSync(path.join(media, "originals", storeA, `${added.id}.jpg`))).toBe(true);

    expect(await updateProduct(a, created.id, form({ status: "published" }))).toEqual({ ok: true, id: created.id, status: "published" });
    // The last photo of a published product stays.
    expect(await deleteProductImage(a, added.id)).toEqual({ ok: false, errors: { image: "lastPhoto" } });
  });

  it("rejects small, broken and foreign uploads without leaving files", async () => {
    const created = await createProduct(a, form());
    if (!created.ok) throw new Error("create failed");
    expect(await addProductImage(a, created.id, await jpeg(1200, 900))).toEqual({ ok: false, errors: { image: "imageTooSmall" } });
    expect(await addProductImage(a, created.id, new Blob(["not an image"]))).toEqual({ ok: false, errors: { image: "imageBroken" } });
    expect(await addProductImage(b, created.id, await jpeg(1600, 1600))).toEqual({ ok: false, errors: { _form: "notFound" } });
    expect(existsSync(path.join(media, "originals", storeB))).toBe(false);
  });

  it("caps photos per product and moves the chosen cover first", async () => {
    const created = await createProduct(a, form());
    if (!created.ok) throw new Error("create failed");
    const photo = await jpeg(1280, 1600);
    const ids: string[] = [];
    for (let i = 0; i < MAX_IMAGES_PER_PRODUCT; i++) {
      const r = await addProductImage(a, created.id, photo);
      if (r.ok) ids.push(r.id);
    }
    expect(ids).toHaveLength(MAX_IMAGES_PER_PRODUCT);
    expect(await addProductImage(a, created.id, photo)).toEqual({ ok: false, errors: { image: "imageLimit" } });

    const last = ids.at(-1)!;
    expect((await setProductCover(a, last)).ok).toBe(true);
    expect((await getProduct(a, created.id))?.images[0].id).toBe(last);
    expect(await setProductCover(b, last)).toEqual({ ok: false, errors: { _form: "notFound" } });

    expect((await deleteProduct(a, created.id)).ok).toBe(true);
    expect(existsSync(path.join(media, "public", "p", last))).toBe(false);
  });

  it("refuses strip-shaped photos and non-string ids", async () => {
    const created = await createProduct(a, form());
    if (!created.ok) throw new Error("create failed");
    expect(await addProductImage(a, created.id, await jpeg(700, 3500))).toEqual({ ok: false, errors: { image: "imageShape" } });
    expect(await deleteProductImage(a, [created.id] as unknown as string)).toEqual({ ok: false, errors: { _form: "notFound" } });
    expect(await getProduct(a, { id: created.id } as unknown as string)).toBeNull();
  });

  it("a product cannot move to another store (trigger)", async () => {
    const created = await createProduct(a, form());
    if (!created.ok) throw new Error("create failed");
    await expect(owner.query("UPDATE products SET store_id = $1 WHERE id = $2", [storeB, created.id])).rejects.toThrow(/cannot change/);
  });

  it("a photo row cannot point at another store's product (trigger)", async () => {
    const created = await createProduct(a, form());
    if (!created.ok) throw new Error("create failed");
    await expect(
      owner.query(
        "INSERT INTO product_images (product_id, store_id, width, height, bytes, format, widths) VALUES ($1, $2, 800, 800, 1, 'jpeg', '{480}')",
        [created.id, storeB],
      ),
    ).rejects.toThrow();
  });
});

describe("mall review (F9)", () => {
  const publicIds = () => withPublicDb((tx) => tx.product.findMany({ where: { storeId: storeR }, select: { id: true } })).then((rows) => rows.map((x) => x.id));

  /** updatedAt exactly as the review page renders it (from the queue, via Prisma). */
  const seen = async (id: string) => (await listReviewQueue(editor, 500))?.find((p) => p.id === id)?.updatedAt.toISOString();

  async function withPhoto(name = `Palto ${run}`) {
    const created = await createProduct(r, form({ name: { uz: name } }));
    if (!created.ok) throw new Error("create failed");
    const photo = await addProductImage(r, created.id, await jpeg(1280, 1600));
    if (!photo.ok) throw new Error("photo failed");
    return { id: created.id, photoId: photo.id };
  }

  it("publishing waits for review; visitors see it only after approval", async () => {
    const { id } = await withPhoto();
    expect(await updateProduct(r, id, form({ name: { uz: `Palto ${run}` }, status: "published" }))).toEqual({ ok: true, id, status: "pending" });
    expect(await publicIds()).not.toContain(id);
    expect((await listReviewQueue(editor))?.some((p) => p.id === id)).toBe(true);

    expect(await approveProduct(editor, id, await seen(id))).toEqual({ ok: true, id });
    expect((await getProduct(r, id))?.status).toBe("published");
    expect(await publicIds()).toContain(id);
    expect(await approveProduct(editor, id, await seen(id))).toEqual({ ok: false, errors: { _form: "notPending" } });
    const { rows } = await owner.query("SELECT action FROM audit_log WHERE entity_id = $1 AND action LIKE 'product.review.%'", [id]);
    expect(rows.map((x) => x.action)).toEqual(["product.review.approve"]);
  });

  it("price and stock change at once on a live product; name, category and photos go back to review", async () => {
    const { id, photoId } = await withPhoto(`Etik ${run}`);
    await updateProduct(r, id, form({ name: { uz: `Etik ${run}` }, status: "published" }));
    await approveProduct(editor, id, await seen(id));

    expect(await updateProduct(r, id, form({ name: { uz: `Etik ${run}` }, price: "299 000", inStock: false, status: "published" }))).toMatchObject({ status: "published" });
    expect(await updateProduct(r, id, form({ name: { uz: `Etik yangi ${run}` }, status: "published" }))).toMatchObject({ status: "pending" });
    expect(await publicIds()).not.toContain(id);

    await approveProduct(editor, id, await seen(id));
    const second = await addProductImage(r, id, await jpeg(1280, 1600));
    expect(second.ok).toBe(true);
    expect((await getProduct(r, id))?.status).toBe("pending");
    await approveProduct(editor, id, await seen(id));
    // Clicking the photo that is already the cover changes nothing and keeps the product live.
    expect((await setProductCover(r, photoId)).ok).toBe(true);
    expect((await getProduct(r, id))?.status).toBe("published");
    if (!second.ok) return;
    expect((await setProductCover(r, second.id)).ok).toBe(true);
    expect((await getProduct(r, id))?.status).toBe("pending");
  });

  it("a decision on a version the reviewer did not see is refused", async () => {
    const { id } = await withPhoto(`Kamar ${run}`);
    await updateProduct(r, id, form({ name: { uz: `Kamar ${run}` }, status: "published" }));
    const opened = await seen(id);
    // The store edits the text, then adds a photo, while the product is still pending.
    await updateProduct(r, id, form({ name: { uz: `Kamar boshqa ${run}` }, status: "published" }));
    expect(await approveProduct(editor, id, opened)).toEqual({ ok: false, errors: { _form: "changed" } });
    const afterText = await seen(id);
    expect((await addProductImage(r, id, await jpeg(1280, 1600))).ok).toBe(true);
    expect(await approveProduct(editor, id, afterText)).toEqual({ ok: false, errors: { _form: "changed" } });
    expect(await rejectProduct(editor, id, afterText, "Rasmni tekshirish kerak")).toEqual({ ok: false, errors: { _form: "changed" } });
    expect(await approveProduct(editor, id, undefined)).toEqual({ ok: false, errors: { _form: "changed" } });
    expect((await getProduct(r, id))?.status).toBe("pending");
    expect(await approveProduct(editor, id, await seen(id))).toEqual({ ok: true, id });
  });

  it("review switched on mid-request: the trigger refusal becomes a form error, not a crash", async () => {
    const { id, photoId } = await withPhoto(`Kepka ${run}`);
    await updateProduct(r, id, form({ name: { uz: `Kepka ${run}` }, status: "published" }));
    await approveProduct(editor, id, await seen(id));
    const stale = { ...r, requiresReview: false }; // permissions read before the mall switched review on
    expect(await addProductImage(stale, id, await jpeg(1280, 1600))).toEqual({ ok: false, errors: { _form: "reviewChanged" } });
    expect(await updateProduct(stale, id, form({ name: { uz: `Kepka yangi ${run}` }, status: "published" }))).toMatchObject({ ok: false, errors: { _form: "reviewChanged" } });
    expect(await deleteProductImage(stale, photoId)).toEqual({ ok: false, errors: { image: "lastPhoto" } });
    expect((await getProduct(r, id))?.status).toBe("published");
  });

  it("send back needs a reason; the store sees it and the next send clears it", async () => {
    const { id } = await withPhoto(`Sharf ${run}`);
    await updateProduct(r, id, form({ name: { uz: `Sharf ${run}` }, status: "published" }));
    expect(await rejectProduct(editor, id, await seen(id), " ")).toEqual({ ok: false, errors: { note: "required" } });
    expect(await rejectProduct(analyst, id, await seen(id), "Rasm xira")).toEqual({ ok: false, errors: { _form: "forbidden" } });
    expect(await rejectProduct(editor, id, await seen(id), "Rasm xira, oq fonda qayta yuklang")).toEqual({ ok: true, id });
    expect(await getProduct(r, id)).toMatchObject({ status: "draft", reviewNote: "Rasm xira, oq fonda qayta yuklang" });

    await updateProduct(r, id, form({ name: { uz: `Sharf ${run}` }, status: "published" }));
    expect(await getProduct(r, id)).toMatchObject({ status: "pending", reviewNote: null });
  });

  it("the database refuses a direct publish or a photo change by the store (trigger)", async () => {
    const { id, photoId } = await withPhoto(`Sumka ${run}`);
    const asTenant = <T>(work: Parameters<typeof prisma.$transaction>[0] extends (tx: infer X) => unknown ? (tx: X) => Promise<T> : never) =>
      prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT set_config('app.store_ids', ${`{${storeR}}`}, true), set_config('app.is_mall_staff', 'false', true)`;
        return work(tx);
      });
    await expect(asTenant((tx) => tx.product.update({ where: { id }, data: { status: "published" } }))).rejects.toThrow(/mall review/);

    await updateProduct(r, id, form({ name: { uz: `Sumka ${run}` }, status: "published" }));
    await approveProduct(editor, id, await seen(id));
    await expect(asTenant((tx) => tx.productImage.delete({ where: { id: photoId } }))).rejects.toThrow(/mall review/);
    await expect(asTenant((tx) => tx.product.update({ where: { id }, data: { name: { uz: "Boshqa" } } }))).rejects.toThrow(/mall review/);
    // Hiding a live product needs no review, and deleting it takes its photos with it.
    expect(await updateProduct(r, id, form({ name: { uz: `Sumka ${run}` }, status: "hidden" }))).toMatchObject({ status: "hidden" });
    expect((await deleteProduct(r, id)).ok).toBe(true);
  });

  it("approval re-checks the publish rule", async () => {
    const { id, photoId } = await withPhoto(`Qolqop ${run}`);
    await updateProduct(r, id, form({ name: { uz: `Qolqop ${run}` }, status: "published" }));
    await owner.query("DELETE FROM product_images WHERE id = $1", [photoId]);
    expect(await approveProduct(editor, id, await seen(id))).toEqual({ ok: false, errors: { _form: "publishBlocked" }, gaps: ["image"] });
  });
});
