// Integration tests for the public site reads (Stage 2D) against the local Postgres.
// Run with: npm run test:db
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { filterStores } from "@/lib/directory";
import { prisma } from "./db";
import { getPublicStore, listDirectory } from "./public";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 8);
const stores: string[] = [];
let categoryId = "";

async function newStore(slug: string, status: string, name: Record<string, string>) {
  const { rows } = await owner.query(
    "INSERT INTO stores (slug, name, unit, status, opening_hours, updated_at) VALUES ($1, $2, $3, $4, $5, now()) RETURNING id",
    [slug, name, "C-3" + run.slice(0, 2), status, { daily: { open: "10:00", close: "22:00" } }],
  );
  // Trusted store, so fixtures can be published directly (the review trigger allows it).
  await owner.query("INSERT INTO store_permissions (store_id, requires_review, updated_at) VALUES ($1, false, now())", [rows[0].id]);
  await owner.query("INSERT INTO store_categories (store_id, category_id) VALUES ($1, $2)", [rows[0].id, categoryId]);
  stores.push(rows[0].id);
  return rows[0].id as string;
}

async function newProduct(storeId: string, name: string, status: string, position: number) {
  const { rows } = await owner.query(
    "INSERT INTO products (store_id, name, price_uzs, status, position, updated_at) VALUES ($1, $2, 99000, 'draft', $3, now()) RETURNING id",
    [storeId, { uz: name }, position],
  );
  const id = rows[0].id as string;
  await owner.query(
    "INSERT INTO product_images (product_id, store_id, position, width, height, bytes, format, widths) VALUES ($1, $2, 0, 1200, 1500, 1000, 'jpeg', '{480,960}')",
    [id, storeId],
  );
  if (status !== "draft") await owner.query("UPDATE products SET status = $2 WHERE id = $1", [id, status]);
  return id;
}

let live = "";
beforeAll(async () => {
  await owner.connect();
  const cat = await owner.query("INSERT INTO categories (slug, name) VALUES ($1, $2) RETURNING id", [`pub-${run}`, { uz: `Poyabzal ${run}`, cy: "Пойабзал", ru: "Обувь" }]);
  categoryId = cat.rows[0].id;
  live = await newStore(`pub-live-${run}`, "published", { uz: `Qadam ${run}`, cy: `Қадам ${run}`, ru: `Кадам ${run}` });
  const draft = await newStore(`pub-draft-${run}`, "draft", { uz: `Qadam yashirin ${run}` });
  const hidden = await newStore(`pub-hidden-${run}`, "hidden", { uz: `Qadam yopiq ${run}` });
  await newProduct(live, "Ikkinchi etik", "published", 20);
  await newProduct(live, "Birinchi etik", "published", 10);
  await newProduct(live, "Tekshiruvdagi etik", "pending", 5);
  await newProduct(live, "Qoralama etik", "draft", 1);
  await newProduct(live, "Yashirilgan etik", "hidden", 2);
  await newProduct(draft, "Qoralama do'kon etigi", "published", 1);
  await newProduct(hidden, "Yopiq do'kon etigi", "published", 1);
});

afterAll(async () => {
  await owner.query("DELETE FROM stores WHERE id = ANY($1::uuid[])", [stores]);
  if (categoryId) await owner.query("DELETE FROM categories WHERE id = $1", [categoryId]);
  await owner.end();
  await prisma.$disconnect();
});

describe("public directory (F2, F3)", () => {
  it("lists only published stores, and their categories", async () => {
    const { stores: list, categories } = await listDirectory();
    const mine = list.filter((s) => s.slug.endsWith(run));
    expect(mine.map((s) => s.slug)).toEqual([`pub-live-${run}`]);
    expect(categories.map((c) => c.id)).toContain(categoryId);
  });

  it("Latin, Cyrillic and Russian queries find the same store; so does the category name", async () => {
    const { stores: list, categories } = await listDirectory();
    for (const q of [`qadam ${run}`, `ҚАДАМ ${run}`, `кадам ${run}`, `обувь ${run}`.replace(` ${run}`, "")]) {
      const found = filterStores(list, categories, { q, locale: "uz" }).filter((s) => s.slug.endsWith(run));
      expect(found.map((s) => s.slug), q).toEqual([`pub-live-${run}`]);
    }
  });
});

describe("public store page", () => {
  it("shows published products in the store's order with their photos", async () => {
    const store = await getPublicStore(`pub-live-${run}`);
    expect(store).not.toBeNull();
    expect(store?.hours).toEqual({ open: "10:00", close: "22:00" });
    expect(store?.categories.map((c) => c.id)).toEqual([categoryId]);
    expect(store?.products.map((p) => p.name.uz)).toEqual(["Birinchi etik", "Ikkinchi etik"]);
    expect(store?.products[0].photos).toHaveLength(1);
    expect(store?.products[0].photos[0]).toMatchObject({ widths: [480, 960], width: 1200, height: 1500 });
  });

  it("draft, hidden, unknown and malformed slugs all look the same: not found", async () => {
    for (const slug of [`pub-draft-${run}`, `pub-hidden-${run}`, `pub-nope-${run}`, "../etc", "A B", "x".repeat(65)]) {
      expect(await getPublicStore(slug), slug).toBeNull();
    }
  });
});
