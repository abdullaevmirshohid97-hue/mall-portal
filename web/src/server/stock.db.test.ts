// Integration tests for the stock ledger (Stage 9; F40) against the local
// Postgres. Run with: npm run test:db
// What they protect:
//   * the level never goes below zero and never reserves more than is on hand,
//     also when two tills sell the last item at the same moment;
//   * the ledger is append-only and the levels are written only by the trigger;
//   * a store sees and moves only its own stock (RLS + store check);
//   * "in stock" follows the ledger once tracked; visitors see only in/low/out;
//   * a repeated delivery form is counted once; products with history are kept.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma, withDbContext, withPublicDb } from "./db";
import { deleteProduct } from "./products";
import { addVariant, adjustStock, countStock, isNotEnough, listMovements, listStock, moveStock, receiveStock, type StockActor } from "./stock";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 6);
const A = randomUUID();
const B = randomUUID();
const userA = `sa-${run}`;
const userB = `sb-${run}`;
const actorA: StockActor = { userId: userA, storeId: A, canEdit: true, canSeeCost: true };
const actorB: StockActor = { userId: userB, storeId: B, canEdit: true, canSeeCost: true };
const tenantA = { userId: userA, storeId: A, canEditCatalog: true, requiresReview: false };
let product = "";
let draftProduct = "";
let variant = "";

async function newProduct(storeId: string, status: string): Promise<string> {
  const { rows } = await owner.query(
    `INSERT INTO products (store_id, name, price_uzs, status, updated_at) VALUES ($1, $2, 100000, $3, now()) RETURNING id`,
    [storeId, { uz: `Ko'ylak ${run}` }, status],
  );
  return rows[0].id;
}

const level = async (v: string) => (await owner.query("SELECT on_hand, reserved FROM stock_levels WHERE variant_id = $1", [v])).rows[0];
const flags = async (p: string) => (await owner.query("SELECT in_stock, track_stock FROM products WHERE id = $1", [p])).rows[0];
const sell = (v: string, qty: number) => withDbContext({ userId: userA, storeIds: [A], isMallStaff: false }, (tx) => moveStock(tx, { storeId: A, variantId: v, kind: "sale", qty: -qty }));

beforeAll(async () => {
  await owner.connect();
  await owner.query(`INSERT INTO stores (id, slug, name, status, updated_at) VALUES ($1, $2, $3, 'published', now()), ($4, $5, $3, 'published', now())`, [
    A,
    `stock-a-${run}`,
    { uz: `Ombor ${run}` },
    B,
    `stock-b-${run}`,
  ]);
  await owner.query(`INSERT INTO store_permissions (store_id, requires_review, updated_at) VALUES ($1, false, now())`, [A]);
  for (const id of [userA, userB]) await owner.query(`INSERT INTO users (id, name, email, role, updated_at) VALUES ($1, $1, $2, 'tenant', now())`, [id, `${id}@test.local`]);
  product = await newProduct(A, "published");
  draftProduct = await newProduct(A, "draft");
});

afterAll(async () => {
  await owner.query("DELETE FROM stock_movements WHERE store_id = ANY($1::uuid[])", [[A, B]]);
  await owner.query("DELETE FROM audit_log WHERE store_id = ANY($1::uuid[])", [[A, B]]).catch(() => undefined);
  await owner.query("DELETE FROM stores WHERE id = ANY($1::uuid[])", [[A, B]]);
  await owner.query("DELETE FROM users WHERE id = ANY($1::text[])", [[userA, userB]]);
  await owner.end();
  await prisma.$disconnect();
});

describe("variants and levels", () => {
  it("every product gets one default variant with a zero level", async () => {
    const { rows } = await owner.query("SELECT v.id, v.is_default, l.on_hand, l.reserved FROM product_variants v JOIN stock_levels l ON l.variant_id = v.id WHERE v.product_id = $1", [product]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ is_default: true, on_hand: 0, reserved: 0 });
    variant = rows[0].id;
  });

  it("a size variant is added; its SKU is unique in the store", async () => {
    const r = await addVariant(actorA, product, { size: "M", color: "qora", sku: `KR-${run}` });
    expect(r.ok).toBe(true);
    expect(await addVariant(actorA, product, { size: "L", sku: `KR-${run}` })).toEqual({ ok: false, errors: { sku: "codeTaken" } });
    expect(await addVariant(actorB, product, { size: "S" })).toEqual({ ok: false, errors: { _form: "notFound" } });
  });
});

describe("the ledger", () => {
  it("a delivery adds stock, starts tracking and is counted once when sent twice", async () => {
    expect((await flags(product)).track_stock).toBe(false);
    const key = `delivery-${run}`;
    expect(await receiveStock(actorA, { variantId: variant, qty: "3", batchNo: "P1", unitCost: "40000" }, key)).toMatchObject({ ok: true, delta: 3 });
    expect(await receiveStock(actorA, { variantId: variant, qty: "3", batchNo: "P1", unitCost: "40000" }, key)).toMatchObject({ ok: true, delta: 0 });
    expect(await level(variant)).toEqual({ on_hand: 3, reserved: 0 });
    expect(await flags(product)).toEqual({ in_stock: true, track_stock: true });
  });

  it("never below zero; the last item cannot be sold twice at once", async () => {
    await expect(sell(variant, 4)).rejects.toSatisfy(isNotEnough);
    await sell(variant, 2);
    const results = await Promise.allSettled([sell(variant, 1), sell(variant, 1)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await level(variant)).toEqual({ on_hand: 0, reserved: 0 });
    expect((await flags(product)).in_stock).toBe(false);
  });

  it("a reserved item is not sold at the till; handing it over takes it off both", async () => {
    await receiveStock(actorA, { variantId: variant, qty: "2" });
    const ctxA = { userId: userA, storeIds: [A], isMallStaff: false };
    await withDbContext(ctxA, (tx) => moveStock(tx, { storeId: A, variantId: variant, kind: "reserve", qty: 2, refType: "order", refId: randomUUID() }));
    expect((await flags(product)).in_stock).toBe(false); // nothing free for others
    await expect(sell(variant, 1)).rejects.toSatisfy(isNotEnough);
    await expect(withDbContext(ctxA, (tx) => moveStock(tx, { storeId: A, variantId: variant, kind: "reserve", qty: 1 }))).rejects.toSatisfy(isNotEnough);
    await withDbContext(ctxA, (tx) => moveStock(tx, { storeId: A, variantId: variant, kind: "fulfil", qty: 1 }));
    await withDbContext(ctxA, (tx) => moveStock(tx, { storeId: A, variantId: variant, kind: "release", qty: 1 }));
    expect(await level(variant)).toEqual({ on_hand: 1, reserved: 0 });
    expect((await flags(product)).in_stock).toBe(true);
  });

  it("stocktake and correction record the difference with a reason; never below what is reserved", async () => {
    expect(await countStock(actorA, { variantId: variant, counted: "5", reason: "reviziya" })).toMatchObject({ ok: true, delta: 4 });
    expect(await countStock(actorA, { variantId: variant, counted: "5", reason: "reviziya" })).toMatchObject({ ok: true, delta: 0 });
    expect(await adjustStock(actorA, { variantId: variant, qty: "-9", reason: "singan" })).toEqual({ ok: false, errors: { qty: "notEnough" } });
    expect(await adjustStock(actorA, { variantId: variant, qty: "-1", reason: "singan" })).toMatchObject({ ok: true, delta: -1 });
    expect(await level(variant)).toEqual({ on_hand: 4, reserved: 0 });
    const history = await listMovements(actorA, { variantId: variant });
    expect(history[0]).toMatchObject({ kind: "adjust", qty: -1, reason: "singan" });
    expect(history.some((m) => m.kind === "receipt" && m.unitCostUzs === 40000)).toBe(true);
    expect((await listMovements({ ...actorA, canSeeCost: false }, { variantId: variant })).every((m) => m.unitCostUzs === null)).toBe(true);
  });

  it("the app cannot rewrite history or write levels; it cannot set in_stock of a tracked product", async () => {
    const ctxA = { userId: userA, storeIds: [A], isMallStaff: false };
    await expect(withDbContext(ctxA, (tx) => tx.$executeRaw`UPDATE stock_movements SET qty = 100 WHERE store_id = ${A}::uuid`)).rejects.toThrow();
    await expect(withDbContext(ctxA, (tx) => tx.$executeRaw`DELETE FROM stock_movements WHERE store_id = ${A}::uuid`)).rejects.toThrow();
    await expect(withDbContext(ctxA, (tx) => tx.$executeRaw`UPDATE stock_levels SET on_hand = 999 WHERE variant_id = ${variant}::uuid`)).rejects.toThrow();
    await withDbContext(ctxA, (tx) => tx.product.update({ where: { id: product }, data: { inStock: false, trackStock: false } }));
    expect(await flags(product)).toEqual({ in_stock: true, track_stock: true });
  });
});

describe("isolation and the public view", () => {
  it("another store sees nothing and cannot move this store's stock", async () => {
    const ctxB = { userId: userB, storeIds: [B], isMallStaff: false };
    expect(await listStock(actorB)).toEqual([]);
    expect(await withDbContext(ctxB, (tx) => tx.stockMovement.count({ where: { storeId: A } }))).toBe(0);
    await expect(withDbContext(ctxB, (tx) => moveStock(tx, { storeId: A, variantId: variant, kind: "receipt", qty: 5 }))).rejects.toThrow();
    await expect(withDbContext(ctxB, (tx) => moveStock(tx, { storeId: B, variantId: variant, kind: "receipt", qty: 5 }))).rejects.toThrow();
    expect(await receiveStock(actorB, { variantId: variant, qty: "5" })).toEqual({ ok: false, errors: { variantId: "required" } });
  });

  it("visitors get in/low/out for a live product only, never the numbers", async () => {
    const states = await withPublicDb((tx) => tx.$queryRaw<{ variant_id: string; state: string }[]>`SELECT * FROM variant_availability(${product}::uuid)`);
    expect(states.find((s) => s.variant_id === variant)?.state).toBe("in");
    expect(Object.keys(states[0]!)).toEqual(["variant_id", "state"]);
    expect(await withPublicDb((tx) => tx.$queryRaw`SELECT * FROM variant_availability(${draftProduct}::uuid)`)).toEqual([]);
    await expect(withPublicDb((tx) => tx.stockLevel.count())).resolves.toBe(0);
  });

  it("a product with stock history is kept; one without is deleted with its default variant", async () => {
    expect(await deleteProduct(tenantA, product)).toEqual({ ok: false, errors: { _form: "hasStock" } });
    expect(await deleteProduct(tenantA, draftProduct)).toEqual({ ok: true, id: draftProduct });
    expect((await owner.query("SELECT count(*)::int AS n FROM product_variants WHERE product_id = $1", [draftProduct])).rows[0].n).toBe(0);
  });
});
