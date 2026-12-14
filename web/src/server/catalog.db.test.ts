// Integration tests for the admin catalog service against the local Postgres.
// Run with: npm run test:db
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "./db";
import {
  createCategory,
  createStore,
  deleteCategory,
  deleteStore,
  getStore,
  listStores,
  updateStore,
  type Actor,
} from "./catalog";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 8);
const superadmin: Actor = { userId: `boss-${run}`, role: "superadmin" };
const editor: Actor = { userId: `editor-${run}`, role: "content_manager" };
const analyst: Actor = { userId: `analyst-${run}`, role: "analyst" };
const tenant: Actor = { userId: `tenant-${run}`, role: "tenant" };

const createdStores: string[] = [];
const createdCategories: string[] = [];

function storeForm(extra: Record<string, unknown> = {}) {
  return { name: { uz: `Test Do'kon ${run}`, cy: "Тест", ru: "Тест" }, description: {}, slug: `test-${run}-${randomUUID().slice(0, 6)}`, ...extra };
}

async function auditRows(entityId: string) {
  const { rows } = await owner.query("SELECT action, actor_id, before, after FROM audit_log WHERE entity_id = $1 ORDER BY id", [entityId]);
  return rows;
}

let categoryId = "";

beforeAll(async () => {
  await owner.connect();
  const res = await createCategory(editor, { name: { uz: `Kiyim ${run}`, cy: "Кийим", ru: "Одежда" }, slug: `kiyim-${run}` });
  expect(res.ok).toBe(true);
  if (res.ok) createdCategories.push((categoryId = res.id));
});

afterAll(async () => {
  // Test rows only; audit_log is append-only and keeps its history.
  if (createdStores.length) await owner.query("DELETE FROM stores WHERE id = ANY($1::uuid[])", [createdStores]);
  if (createdCategories.length) await owner.query("DELETE FROM categories WHERE id = ANY($1::uuid[])", [createdCategories]);
  await owner.end();
  await prisma.$disconnect();
});

describe("stores", () => {
  it("content manager creates a draft store; it is audited", async () => {
    const res = await createStore(editor, storeForm({ unit: "214", categoryIds: [categoryId] }));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    createdStores.push(res.id);

    const store = await getStore(editor, res.id);
    expect(store).toMatchObject({ status: "draft", unit: "214", categories: [{ categoryId }] });
    expect(store?.completeness).toBe(43); // names, unit, category of 7 items

    const audit = await auditRows(res.id);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ action: "store.create", actor_id: editor.userId, before: null });
    expect(audit[0].after.slug).toBe(store?.slug);
  });

  it("analysts and tenants cannot write, and nothing is stored", async () => {
    const slug = `nope-${run}`;
    expect(await createStore(analyst, storeForm({ slug }))).toEqual({ ok: false, errors: { _form: "forbidden" } });
    expect(await createStore(tenant, storeForm({ slug }))).toEqual({ ok: false, errors: { _form: "forbidden" } });
    const { rowCount } = await owner.query("SELECT 1 FROM stores WHERE slug = $1", [slug]);
    expect(rowCount).toBe(0);
    expect(await listStores(tenant)).toBeNull();
  });

  it("a taken slug is a field error, not a crash", async () => {
    const first = await createStore(editor, storeForm());
    if (first.ok) createdStores.push(first.id);
    const store = first.ok ? await getStore(editor, first.id) : null;
    const second = await createStore(editor, storeForm({ slug: store?.slug }));
    expect(second).toEqual({ ok: false, errors: { slug: "slugTaken" }, missing: undefined });
  });

  it("an unknown category id is rejected", async () => {
    const res = await createStore(editor, storeForm({ categoryIds: [randomUUID()] }));
    expect(res).toMatchObject({ ok: false, errors: { categoryIds: "invalid" } });
  });

  it("publishing needs names in 3 languages, unit and category", async () => {
    const draft = await createStore(editor, storeForm({ name: { uz: `Faqat lotin ${run}` } }));
    expect(draft.ok).toBe(true);
    if (!draft.ok) return;
    createdStores.push(draft.id);

    const blocked = await updateStore(editor, draft.id, storeForm({ name: { uz: "Faqat lotin" }, status: "published" }));
    expect(blocked).toEqual({ ok: false, errors: { status: "publishMissing" }, missing: ["names", "unit", "category"] });

    const ok = await updateStore(editor, draft.id, storeForm({ unit: "101", categoryIds: [categoryId], status: "published", phone: "90 123 45 67" }));
    expect(ok.ok).toBe(true);
    const store = await getStore(editor, draft.id);
    expect(store).toMatchObject({ status: "published", phone: "+998901234567" });
    expect((await auditRows(draft.id)).map((r) => r.action)).toEqual(["store.create", "store.update"]);
  });

  it("only the superadmin deletes; the delete is audited with the old row", async () => {
    const res = await createStore(editor, storeForm());
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    createdStores.push(res.id);

    expect(await deleteStore(editor, res.id)).toEqual({ ok: false, errors: { _form: "forbidden" } });
    expect(await getStore(editor, res.id)).not.toBeNull();

    expect(await deleteStore(superadmin, res.id)).toEqual({ ok: true, id: res.id });
    expect(await getStore(superadmin, res.id)).toBeNull();
    const audit = await auditRows(res.id);
    expect(audit.at(-1)).toMatchObject({ action: "store.delete", actor_id: superadmin.userId, after: null });
    expect(audit.at(-1).before.id).toBe(res.id);
  });

  it("bad ids are 'not found', never a database error", async () => {
    expect(await getStore(editor, "1 OR 1=1")).toBeNull();
    expect(await updateStore(editor, "not-a-uuid", storeForm())).toEqual({ ok: false, errors: { _form: "notFound" } });
    expect(await deleteStore(superadmin, randomUUID())).toEqual({ ok: false, errors: { _form: "notFound" } });
  });
});

describe("categories", () => {
  it("deleting a category unlinks it and lowers store completeness", async () => {
    const cat = await createCategory(editor, { name: { uz: `Vaqtincha ${run}`, cy: "Вақтинча", ru: "Временная" } });
    expect(cat.ok).toBe(true);
    if (!cat.ok) return;
    createdCategories.push(cat.id);
    const store = await createStore(editor, storeForm({ unit: "7", categoryIds: [cat.id] }));
    if (!store.ok) throw new Error("store not created");
    createdStores.push(store.id);
    expect((await getStore(editor, store.id))?.completeness).toBe(43);

    expect(await deleteCategory(editor, cat.id)).toEqual({ ok: false, errors: { _form: "forbidden" } });
    expect(await deleteCategory(superadmin, cat.id)).toEqual({ ok: true, id: cat.id });

    const after = await getStore(editor, store.id);
    expect(after?.categories).toEqual([]);
    expect(after?.completeness).toBe(29);
  });

  it("all three names are required", async () => {
    expect(await createCategory(editor, { name: { uz: "Faqat" } })).toMatchObject({
      ok: false,
      errors: { "name.cy": "required", "name.ru": "required" },
    });
  });
});

describe("audit chain", () => {
  it("still verifies after catalog writes", async () => {
    const { rows } = await owner.query("SELECT audit_log_verify() AS broken");
    expect(rows[0].broken).toBeNull();
  });
});
