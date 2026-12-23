import "server-only";
// Stock in the cabinet (Stage 9; PRD F40): variants, deliveries (receipts),
// stocktakes (counts), corrections, and the movement history. The ledger itself
// lives in the database (stock_movements + trigger); this module checks the
// person's rights, validates the input and turns database refusals into messages.
// moveStock() is the one door later stages use (orders reserve, the till sells).
import { Prisma } from "@/generated/prisma/client";
import type { FieldErrors } from "@/lib/catalog";
import { catalogEditable } from "@/lib/store-perms";
import { normalizeCode, normalizeSerial, parseSerials, parseAdjust, parseCount, parseReceipt, parseVariantInput, type MovementKind } from "@/lib/stock";
import { withDbContext } from "./db";
import type { TenantContext } from "./tenant";

type Tx = Prisma.TransactionClient;

export type StockActor = { userId: string; storeId: string; canEdit: boolean; canSeeCost: boolean };

/**
 * The store's own team. ASSUMPTION (OPEN_QUESTIONS #90): until store staff roles
 * exist (Stage 13), the cabinet account is the owner and may see purchase prices.
 */
export function stockActor(t: TenantContext): StockActor | null {
  return t.store ? { userId: t.session.userId, storeId: t.store.id, canEdit: catalogEditable(t.perms), canSeeCost: true } : null;
}

export type StockResult = { ok: true; id?: string; delta?: number } | { ok: false; errors: FieldErrors };
const fail = (errors: FieldErrors): StockResult => ({ ok: false, errors });
const FORBIDDEN = fail({ _form: "forbidden" });
const NOT_FOUND = fail({ _form: "notFound" });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ctx = (a: { userId: string | null; storeId: string }) => ({ userId: a.userId, storeIds: [a.storeId], isMallStaff: false });

/** The database said "not enough stock" (trigger stock_movements_apply). */
export const isNotEnough = (e: unknown) => e instanceof Error && e.message.includes("stock: not enough");
const isUnique = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

function tashkentToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tashkent" }).format(new Date());
}

// ------------------------------------------------------------------ the one door

export type Move = {
  storeId: string;
  variantId: string;
  kind: MovementKind;
  qty: number;
  actorId?: string | null;
  refType?: string | null;
  refId?: string | null;
  idemKey?: string | null;
  reason?: string | null;
  batchNo?: string | null;
  unitCostUzs?: number | null;
  receivedOn?: string | null;
};

/**
 * Adds one movement inside the caller's transaction. Throws on "not enough"
 * (check with isNotEnough) so the caller's whole transaction rolls back.
 */
export async function moveStock(tx: Tx, m: Move): Promise<{ id: string }> {
  return tx.stockMovement.create({
    data: {
      storeId: m.storeId,
      variantId: m.variantId,
      kind: m.kind,
      qty: m.qty,
      actorId: m.actorId ?? null,
      refType: m.refType ?? null,
      refId: m.refId ?? null,
      idemKey: m.idemKey ?? null,
      reason: m.reason ?? null,
      batchNo: m.batchNo ?? null,
      unitCostUzs: m.unitCostUzs ?? null,
      receivedOn: m.receivedOn ? new Date(`${m.receivedOn}T00:00:00Z`) : null,
    },
    select: { id: true },
  });
}

// ------------------------------------------------------------------ reads

export type StockFilter = "all" | "low" | "out";

export type StockRow = {
  variantId: string;
  productId: string;
  productName: Prisma.JsonValue;
  isDefault: boolean;
  size: string | null;
  color: string | null;
  sku: string | null;
  barcode: string | null;
  priceUzs: number;
  lowStockAt: number;
  archived: boolean;
  onHand: number;
  reserved: number;
  trackStock: boolean;
};

/** Every variant of the store with its level; filters by words, "low" and "out". */
export async function listStock(a: StockActor, opts: { q?: string; filter?: StockFilter } = {}): Promise<StockRow[]> {
  const rows = await withDbContext(ctx(a), (tx) =>
    tx.productVariant.findMany({
      where: { storeId: a.storeId, archived: false },
      select: {
        id: true,
        isDefault: true,
        size: true,
        color: true,
        sku: true,
        barcode: true,
        priceUzs: true,
        lowStockAt: true,
        archived: true,
        level: { select: { onHand: true, reserved: true } },
        product: { select: { id: true, name: true, priceUzs: true, salePriceUzs: true, trackStock: true, position: true, searchText: true } },
      },
      orderBy: [{ product: { position: "asc" } }, { isDefault: "desc" }, { position: "asc" }, { createdAt: "asc" }],
      take: 2000,
    }),
  );
  const words = (opts.q ?? "").toLowerCase().split(/\s+/).filter(Boolean).slice(0, 5);
  return rows
    .map((v) => ({
      variantId: v.id,
      productId: v.product.id,
      productName: v.product.name,
      isDefault: v.isDefault,
      size: v.size,
      color: v.color,
      sku: v.sku,
      barcode: v.barcode,
      priceUzs: v.priceUzs ?? v.product.salePriceUzs ?? v.product.priceUzs,
      lowStockAt: v.lowStockAt,
      archived: v.archived,
      onHand: v.level?.onHand ?? 0,
      reserved: v.level?.reserved ?? 0,
      trackStock: v.product.trackStock,
      haystack: `${v.product.searchText} ${v.size ?? ""} ${v.color ?? ""} ${v.sku ?? ""} ${v.barcode ?? ""}`.toLowerCase(),
    }))
    .filter((r) => words.every((w) => r.haystack.includes(w)))
    .filter((r) => {
      const free = r.onHand - r.reserved;
      if (opts.filter === "out") return r.trackStock && free <= 0;
      if (opts.filter === "low") return r.trackStock && free > 0 && free <= r.lowStockAt;
      return true;
    })
    .map((r) => {
      const { haystack, ...row } = r;
      void haystack;
      return row;
    });
}

/** A scanned barcode or a typed SKU -> the variant (own store only). */
export async function findByCode(a: StockActor, raw: unknown): Promise<string | null> {
  const code = normalizeCode(raw);
  if (!code) return null;
  const v = await withDbContext(ctx(a), (tx) =>
    tx.productVariant.findFirst({ where: { storeId: a.storeId, archived: false, OR: [{ barcode: code }, { sku: code }] }, select: { id: true } }),
  );
  return v?.id ?? null;
}

export type MovementRow = {
  id: string;
  kind: string;
  qty: number;
  createdAt: Date;
  batchNo: string | null;
  unitCostUzs: number | null;
  reason: string | null;
  refType: string | null;
  actorName: string | null;
  productName: Prisma.JsonValue;
  size: string | null;
  color: string | null;
};

/** The newest movements; the purchase price only for those allowed to see it (F41). */
export async function listMovements(a: StockActor, opts: { variantId?: string; take?: number } = {}): Promise<MovementRow[]> {
  const rows = await withDbContext(ctx(a), (tx) =>
    tx.stockMovement.findMany({
      where: { storeId: a.storeId, ...(opts.variantId && UUID.test(opts.variantId) ? { variantId: opts.variantId } : {}) },
      select: {
        id: true,
        kind: true,
        qty: true,
        createdAt: true,
        batchNo: true,
        unitCostUzs: true,
        reason: true,
        refType: true,
        actor: { select: { name: true } },
        variant: { select: { size: true, color: true, product: { select: { name: true } } } },
      },
      orderBy: { seq: "desc" },
      take: Math.min(Math.max(opts.take ?? 50, 1), 200),
    }),
  );
  return rows.map((m) => ({
    id: m.id,
    kind: m.kind,
    qty: m.qty,
    createdAt: m.createdAt,
    batchNo: m.batchNo,
    unitCostUzs: a.canSeeCost ? m.unitCostUzs : null,
    reason: m.reason,
    refType: m.refType,
    actorName: m.actor?.name ?? null,
    productName: m.variant.product.name,
    size: m.variant.size,
    color: m.variant.color,
  }));
}

/** Products for the "add variant" picker. */
export async function listProductsForStock(a: StockActor) {
  return withDbContext(ctx(a), (tx) =>
    tx.product.findMany({ where: { storeId: a.storeId }, select: { id: true, name: true }, orderBy: [{ position: "asc" }, { createdAt: "asc" }], take: 2000 }),
  );
}

// ------------------------------------------------------------------ writes

async function audit(tx: Tx, a: StockActor, action: string, entity: string, entityId: string, after: unknown) {
  await tx.auditLog.create({
    data: { actorId: a.userId, actorKind: "staff", action, entity, entityId, storeId: a.storeId, after: JSON.parse(JSON.stringify(after)) as Prisma.InputJsonValue },
  });
}

/** A new size/colour of one of the store's products. */
export async function addVariant(a: StockActor, productId: unknown, raw: Record<string, unknown>): Promise<StockResult> {
  if (!a.canEdit) return FORBIDDEN;
  if (typeof productId !== "string" || !UUID.test(productId)) return fail({ productId: "required" });
  const parsed = parseVariantInput(raw);
  if (!parsed.ok) return fail(parsed.errors);
  if (!parsed.value.size && !parsed.value.color) return fail({ size: "sizeOrColor" });
  try {
    return await withDbContext(ctx(a), async (tx) => {
      const product = await tx.product.findFirst({ where: { id: productId, storeId: a.storeId }, select: { id: true } });
      if (!product) return NOT_FOUND;
      const count = await tx.productVariant.count({ where: { productId } });
      if (count >= 200) return fail({ _form: "tooManyVariants" });
      const v = await tx.productVariant.create({ data: { productId, storeId: a.storeId, ...parsed.value, position: count }, select: { id: true } });
      await audit(tx, a, "variant.create", "product_variant", v.id, { productId, ...parsed.value });
      return { ok: true, id: v.id } as StockResult;
    });
  } catch (e) {
    if (isUnique(e)) return fail({ sku: "codeTaken" });
    throw e;
  }
}

/** Edits size, colour, codes, own price or the "few left" limit. */
export async function updateVariant(a: StockActor, id: unknown, raw: Record<string, unknown>): Promise<StockResult> {
  if (!a.canEdit) return FORBIDDEN;
  if (typeof id !== "string" || !UUID.test(id)) return NOT_FOUND;
  const parsed = parseVariantInput(raw);
  if (!parsed.ok) return fail(parsed.errors);
  try {
    return await withDbContext(ctx(a), async (tx) => {
      const v = await tx.productVariant.findFirst({ where: { id, storeId: a.storeId }, select: { id: true, isDefault: true } });
      if (!v) return NOT_FOUND;
      if (!v.isDefault && !parsed.value.size && !parsed.value.color) return fail({ size: "sizeOrColor" });
      await tx.productVariant.update({ where: { id }, data: parsed.value });
      await audit(tx, a, "variant.update", "product_variant", id, parsed.value);
      return { ok: true, id } as StockResult;
    });
  } catch (e) {
    if (isUnique(e)) return fail({ sku: "codeTaken" });
    throw e;
  }
}

/** Hides a variant that is no longer sold (its history stays); the default one cannot be hidden. */
export async function archiveVariant(a: StockActor, id: unknown, archived: boolean): Promise<StockResult> {
  if (!a.canEdit) return FORBIDDEN;
  if (typeof id !== "string" || !UUID.test(id)) return NOT_FOUND;
  return withDbContext(ctx(a), async (tx) => {
    const v = await tx.productVariant.findFirst({ where: { id, storeId: a.storeId }, select: { id: true, isDefault: true, level: { select: { reserved: true } } } });
    if (!v) return NOT_FOUND;
    if (v.isDefault) return fail({ _form: "defaultVariant" });
    if (archived && (v.level?.reserved ?? 0) > 0) return fail({ _form: "hasReserved" });
    await tx.productVariant.update({ where: { id }, data: { archived } });
    await audit(tx, a, archived ? "variant.archive" : "variant.restore", "product_variant", id, { archived });
    return { ok: true, id } as StockResult;
  });
}

async function ownVariant(tx: Tx, a: StockActor, variantId: string) {
  return tx.productVariant.findFirst({ where: { id: variantId, storeId: a.storeId }, select: { id: true, archived: true, level: { select: { onHand: true, reserved: true } } } });
}

/** A delivery: adds stock, with batch number, purchase price and date. `idemKey` stops a double submit. */
export async function receiveStock(a: StockActor, raw: Record<string, unknown>, idemKey?: string): Promise<StockResult> {
  if (!a.canEdit) return FORBIDDEN;
  const parsed = parseReceipt(raw, tashkentToday());
  if (!parsed.ok) return fail(parsed.errors);
  const r = parsed.value;
  const serials = parseSerials(raw.serials, Math.min(r.qty, 1000));
  if (!serials) return fail({ serials: "serials" });
  try {
    return await withDbContext(ctx(a), async (tx) => {
      const v = await ownVariant(tx, a, r.variantId);
      if (!v) return fail({ variantId: "required" });
      if (v.archived) return fail({ variantId: "archived" });
      const m = await moveStock(tx, {
        storeId: a.storeId,
        variantId: r.variantId,
        kind: "receipt",
        qty: r.qty,
        actorId: a.userId,
        batchNo: r.batchNo,
        unitCostUzs: a.canSeeCost ? r.unitCostUzs : null,
        receivedOn: r.receivedOn,
        idemKey: idemKey && idemKey.length >= 8 ? idemKey.slice(0, 80) : null,
      });
      // After the movement: the same form sent twice stops at its key above, not here.
      if (serials.length) {
        if (await tx.productSerial.count({ where: { storeId: a.storeId, serial: { in: serials } } })) throw new SerialTakenError();
        await tx.productSerial.createMany({ data: serials.map((serial) => ({ storeId: a.storeId, variantId: r.variantId, serial, receiptId: m.id })) });
      }
      return { ok: true, id: m.id, delta: r.qty } as StockResult;
    });
  } catch (e) {
    if (e instanceof SerialTakenError) return fail({ serials: "serialTaken" });
    if (isUnique(e)) {
      // Either this form was already counted, or two people entered one number at the same moment.
      const seen = idemKey ? await withDbContext(ctx(a), (tx) => tx.stockMovement.count({ where: { storeId: a.storeId, idemKey: idemKey.slice(0, 80) } })) : 0;
      return seen ? { ok: true, delta: 0 } : fail({ serials: "serialTaken" });
    }
    throw e;
  }
}

/** A number already in this store: the whole delivery is rolled back. */
class SerialTakenError extends Error {}

export type SerialTrace = {
  serial: string;
  variantId: string;
  productName: Prisma.JsonValue;
  size: string | null;
  color: string | null;
  active: boolean;
  receipt: { at: Date; batchNo: string | null; receivedOn: Date | null };
  sales: { soldAt: Date; returnedAt: Date | null; seq: string; staffName: string | null }[];
};

/** One unit's way from the delivery to the sale, its seller and receipt (F40). */
export async function traceSerial(a: StockActor, raw: unknown): Promise<SerialTrace | null> {
  const serial = normalizeSerial(raw);
  if (!serial) return null;
  const u = await withDbContext(ctx(a), (tx) =>
    tx.productSerial.findFirst({
      where: { storeId: a.storeId, serial },
      select: {
        variantId: true,
        active: true,
        variant: { select: { size: true, color: true, product: { select: { name: true } } } },
        receipt: { select: { createdAt: true, batchNo: true, receivedOn: true } },
        sales: { orderBy: { soldAt: "asc" }, select: { soldAt: true, returnedAt: true, saleItem: { select: { sale: { select: { seq: true, staff: { select: { name: true } } } } } } } },
      },
    }),
  );
  if (!u) return null;
  return {
    serial,
    variantId: u.variantId,
    productName: u.variant.product.name,
    size: u.variant.size,
    color: u.variant.color,
    active: u.active,
    receipt: { at: u.receipt.createdAt, batchNo: u.receipt.batchNo, receivedOn: u.receipt.receivedOn },
    sales: u.sales.map((s) => ({ soldAt: s.soldAt, returnedAt: s.returnedAt, seq: s.saleItem.sale.seq.toString(), staffName: s.saleItem.sale.staff?.name ?? null })),
  };
}

/** A stocktake line: the counted number replaces the level; the difference is recorded with the reason. */
export async function countStock(a: StockActor, raw: Record<string, unknown>): Promise<StockResult> {
  if (!a.canEdit) return FORBIDDEN;
  const parsed = parseCount(raw);
  if (!parsed.ok) return fail(parsed.errors);
  const c = parsed.value;
  try {
    return await withDbContext(ctx(a), async (tx) => {
      const v = await ownVariant(tx, a, c.variantId);
      if (!v) return fail({ variantId: "required" });
      const level = await tx.stockLevel.findUnique({ where: { variantId: c.variantId }, select: { onHand: true, reserved: true } });
      if (c.counted < (level?.reserved ?? 0)) return fail({ counted: "belowReserved" });
      // The database compares under the row lock (stock_count): a sale in between is not lost.
      const [{ delta }] = await tx.$queryRaw<{ delta: number }[]>`SELECT stock_count(${a.storeId}::uuid, ${c.variantId}::uuid, ${c.counted}::int, ${c.reason}, ${a.userId}) AS delta`;
      if (delta === 0) return { ok: true, delta: 0 } as StockResult;
      await audit(tx, a, "stock.count", "product_variant", c.variantId, { before: c.counted - delta, counted: c.counted, reason: c.reason });
      return { ok: true, delta } as StockResult;
    });
  } catch (e) {
    if (isNotEnough(e)) return fail({ counted: "belowReserved" });
    throw e;
  }
}

/** A correction (broken, lost, found) with a reason. */
export async function adjustStock(a: StockActor, raw: Record<string, unknown>): Promise<StockResult> {
  if (!a.canEdit) return FORBIDDEN;
  const parsed = parseAdjust(raw);
  if (!parsed.ok) return fail(parsed.errors);
  const r = parsed.value;
  try {
    return await withDbContext(ctx(a), async (tx) => {
      const v = await ownVariant(tx, a, r.variantId);
      if (!v) return fail({ variantId: "required" });
      const m = await moveStock(tx, { storeId: a.storeId, variantId: r.variantId, kind: "adjust", qty: r.qty, actorId: a.userId, reason: r.reason });
      await audit(tx, a, "stock.adjust", "product_variant", r.variantId, { qty: r.qty, reason: r.reason });
      return { ok: true, id: m.id, delta: r.qty } as StockResult;
    });
  } catch (e) {
    if (isNotEnough(e)) return fail({ qty: "notEnough" });
    throw e;
  }
}
