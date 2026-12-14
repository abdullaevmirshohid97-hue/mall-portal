// Integration tests for store products (Stage 2B) against the local Postgres.
// Run with: npm run test:db
import "dotenv/config";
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
import type { TenantActor } from "./tenant";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 8);
let media = "";
let storeA = "";
let storeB = "";
let a: TenantActor;
let b: TenantActor;

const form = (extra: Record<string, unknown> = {}) => ({ name: { uz: `Jinsi ${run}` }, description: {}, price: "349 000", ...extra });

async function jpeg(width: number, height: number) {
  const buf = await sharp({ create: { width, height, channels: 3, background: "#1F5FBF" } }).jpeg().toBuffer();
  return new Blob([new Uint8Array(buf)], { type: "image/jpeg" });
}

async function newStore(slug: string) {
  const { rows } = await owner.query("INSERT INTO stores (slug, name, updated_at) VALUES ($1, $2, now()) RETURNING id", [slug, { uz: slug }]);
  return rows[0].id as string;
}

beforeAll(async () => {
  await owner.connect();
  media = await mkdtemp(path.join(tmpdir(), "poytaxt-media-"));
  process.env.MEDIA_ROOT = media;
  storeA = await newStore(`prod-a-${run}`);
  storeB = await newStore(`prod-b-${run}`);
  a = { userId: `tenant-a-${run}`, storeId: storeA, canEditCatalog: true };
  b = { userId: `tenant-b-${run}`, storeId: storeB, canEditCatalog: true };
});

afterAll(async () => {
  await owner.query("DELETE FROM stores WHERE id = ANY($1::uuid[])", [[storeA, storeB].filter(Boolean)]);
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

    expect(await updateProduct(a, created.id, form({ status: "published" }))).toEqual({ ok: true, id: created.id });
    // The last photo of a published product stays.
    expect(await deleteProductImage(a, added.id)).toEqual({ ok: false, errors: { image: "lastPhoto" } });
  });

  it("rejects small, broken and foreign uploads without leaving files", async () => {
    const created = await createProduct(a, form());
    if (!created.ok) throw new Error("create failed");
    expect(await addProductImage(a, created.id, await jpeg(400, 300))).toEqual({ ok: false, errors: { image: "imageTooSmall" } });
    expect(await addProductImage(a, created.id, new Blob(["not an image"]))).toEqual({ ok: false, errors: { image: "imageBroken" } });
    expect(await addProductImage(b, created.id, await jpeg(800, 800))).toEqual({ ok: false, errors: { _form: "notFound" } });
    expect(existsSync(path.join(media, "originals", storeB))).toBe(false);
  });

  it("caps photos per product and moves the chosen cover first", async () => {
    const created = await createProduct(a, form());
    if (!created.ok) throw new Error("create failed");
    const photo = await jpeg(800, 1000);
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
