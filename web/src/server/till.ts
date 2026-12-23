import "server-only";
// The till (POS), store staff and KPI (Stage 13; PRD F41, F42, F44).
//   * Staff are people of one store with a role (permission matrix) and a PIN.
//     They have no web login yet (#94): the till runs in the store's cabinet
//     session and every sale or return asks for the seller's PIN.
//   * "To'landi" = the sale row, its lines, stock out and the seller's KPI in
//     ONE transaction; the idempotency key turns a double click into one sale.
//   * A till sale is returned at the counter with the same over-refund guard
//     as online returns (returns point at the sale).
import { randomBytes, randomUUID, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import type { FieldErrors, LocalizedText } from "@/lib/catalog";
import { RETURN_REASONS } from "@/lib/returns";
import { matchesWords, queryWords, searchKeyOf } from "@/lib/search";
import { normalizeSerial, variantLabel } from "@/lib/stock";
import {
  DEFAULT_ROLES,
  PIN_LOCK_MINUTES,
  PIN_MAX_FAILS,
  ROLE_KEYS,
  discountFor,
  kpiForLines,
  monthRange,
  parseCategoryKpi,
  parseRolePerms,
  parseStaffInput,
  parseTillSale,
  payFor,
  percentHundredths,
  pinProblem,
  refundMethodFor,
  type PayLine,
} from "@/lib/till";
import { unitPrice } from "@/lib/orders";
import { tillCodeHash } from "./customer-rights";
import { withDbContext } from "./db";
import { planReturnLines } from "./returns";
import { isNotEnough, moveStock } from "./stock";
import type { TenantContext } from "./tenant";

type Tx = Prisma.TransactionClient;
export type TillActor = { userId: string; storeId: string; enabled: boolean };
export type TillResult = { ok: true; id?: string; seq?: string; totalUzs?: number; refundUzs?: number; method?: string } | { ok: false; errors: FieldErrors };
const fail = (errors: FieldErrors): TillResult => ({ ok: false, errors });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const asStore = (a: { userId: string; storeId: string }) => ({ userId: a.userId, storeIds: [a.storeId], isMallStaff: false });
const isUnique = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

/** The till is open when the mall lets the store see sales (store permissions, F29). */
export function tillActor(t: TenantContext): TillActor | null {
  return t.store ? { userId: t.session.userId, storeId: t.store.id, enabled: t.perms.canViewSales } : null;
}

async function audit(tx: Tx, a: TillActor, action: string, entity: string, entityId: string, after: unknown) {
  await tx.auditLog.createMany({ data: [{ actorId: a.userId, actorKind: "staff", action, entity, entityId, storeId: a.storeId, after: JSON.parse(JSON.stringify(after)) }] });
}

// ------------------------------------------------------------------ PIN

const SCRYPT: ScryptOptions = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const scrypt = (pin: string, salt: Buffer) =>
  new Promise<Buffer>((ok, no) => scryptCb(pin, salt, 32, SCRYPT, (err, key) => (err ? no(err) : ok(key))));

/** scrypt with a random salt: a stolen table does not give the PINs away cheaply. */
export async function hashPin(pin: string): Promise<string> {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("base64url")}$${(await scrypt(pin, salt)).toString("base64url")}`;
}

async function pinMatches(pin: string, stored: string): Promise<boolean> {
  const [kind, salt, hash] = stored.split("$");
  if (kind !== "scrypt" || !salt || !hash) return false;
  const want = Buffer.from(hash, "base64url");
  const got = await scrypt(pin, Buffer.from(salt, "base64url"));
  return got.length === want.length && timingSafeEqual(got, want);
}

type Seller = { id: string; name: string; kpiHundredths: number; categoryKpi: Map<string, number>; role: { canSell: boolean; canDiscount: boolean; discountLimitPct: number; canReturn: boolean } };

/**
 * Checks a person's PIN in its own transaction (so a wrong try is counted even
 * when nothing else happens). 5 wrong tries lock the person for 15 minutes,
 * each next 5 for twice as long (S18 follow-up).
 */
type PinCheck = { ok: true; seller: Seller } | { ok: false; errors: FieldErrors };

export async function checkPin(a: TillActor, staffId: unknown, pin: unknown, now = new Date()): Promise<PinCheck> {
  if (!isId(staffId)) return { ok: false, errors: { staffId: "staff" } };
  if (typeof pin !== "string" || !/^\d{4,6}$/.test(pin)) return { ok: false, errors: { pin: "pin" } };
  return withDbContext(asStore(a), async (tx): Promise<PinCheck> => {
    await tx.$queryRaw`SELECT id FROM store_staff WHERE id = ${staffId}::uuid FOR UPDATE`;
    const s = await tx.storeStaff.findFirst({
      where: { id: staffId, storeId: a.storeId },
      select: { id: true, name: true, active: true, pinHash: true, pinFailed: true, lockedUntil: true, kpiPercent: true, categoryKpi: { select: { categoryId: true, percent: true } }, role: { select: { canSell: true, canDiscount: true, discountLimitPct: true, canReturn: true, archived: true } } },
    });
    if (!s || !s.active || s.role.archived) return { ok: false as const, errors: { staffId: "staff" } };
    if (s.lockedUntil && s.lockedUntil > now) return { ok: false as const, errors: { pin: "locked" } };
    if (!(await pinMatches(pin, s.pinHash))) {
      // The count is not reset by a lock: every next 5 wrong tries lock twice as long
      // (15 min, 30 min, 1 h … up to a day), so a 4-digit PIN cannot be walked through.
      const failed = Math.min(s.pinFailed + 1, 100);
      const lock = failed % PIN_MAX_FAILS === 0 || failed === 100;
      const minutes = Math.min(PIN_LOCK_MINUTES * 2 ** (Math.floor(failed / PIN_MAX_FAILS) - 1), 24 * 60);
      await tx.storeStaff.update({ where: { id: s.id }, data: { pinFailed: failed, lockedUntil: lock ? new Date(now.getTime() + minutes * 60_000) : s.lockedUntil } });
      if (lock) await audit(tx, a, "till.pinLocked", "storeStaff", s.id, { name: s.name });
      return { ok: false as const, errors: { pin: lock ? "locked" : "badPin" } };
    }
    if (s.pinFailed > 0 || s.lockedUntil) await tx.storeStaff.update({ where: { id: s.id }, data: { pinFailed: 0, lockedUntil: null } });
    return { ok: true as const, seller: { id: s.id, name: s.name, kpiHundredths: percentHundredths(s.kpiPercent.toString()) ?? 0, categoryKpi: new Map(s.categoryKpi.map((c) => [c.categoryId, percentHundredths(c.percent.toString()) ?? 0])), role: s.role } };
  });
}

// ------------------------------------------------------------------ roles and staff (store owner)

/** The four starting roles, made the first time a store opens its staff page. */
async function ensureRoles(tx: Tx, storeId: string) {
  if ((await tx.storeRole.count({ where: { storeId } })) > 0) return;
  await tx.storeRole.createMany({ data: ROLE_KEYS.map((key) => ({ storeId, key, name: key, ...DEFAULT_ROLES[key] })), skipDuplicates: true });
}

const roleSelect = {
  id: true,
  key: true,
  name: true,
  canSell: true,
  canDiscount: true,
  discountLimitPct: true,
  canChangePrice: true,
  canSeeCost: true,
  canReceive: true,
  canCount: true,
  canReturn: true,
  canViewReports: true,
  canManagePayroll: true,
  archived: true,
} satisfies Prisma.StoreRoleSelect;

const staffSelect = {
  id: true,
  name: true,
  phone: true,
  roleId: true,
  active: true,
  lockedUntil: true,
  payType: true,
  baseSalaryUzs: true,
  kpiPercent: true,
  planUzs: true,
  bonusUzs: true,
  categoryKpi: { select: { categoryId: true, percent: true } },
} satisfies Prisma.StoreStaffSelect;

export async function staffPage(a: TillActor) {
  return withDbContext(asStore(a), async (tx) => {
    await ensureRoles(tx, a.storeId);
    const roles = await tx.storeRole.findMany({ where: { storeId: a.storeId }, select: roleSelect, orderBy: [{ archived: "asc" }, { createdAt: "asc" }] });
    const staff = await tx.storeStaff.findMany({ where: { storeId: a.storeId }, select: staffSelect, orderBy: [{ active: "desc" }, { name: "asc" }] });
    const categories = await tx.category.findMany({ select: { id: true, name: true }, orderBy: [{ sortOrder: "asc" }, { slug: "asc" }] });
    const now = new Date();
    return { roles, categories: categories.map((c) => ({ id: c.id, name: c.name as LocalizedText })), staff: staff.map(({ lockedUntil, categoryKpi, ...s }) => ({ ...s, categoryKpi: Object.fromEntries(categoryKpi.map((c) => [c.categoryId, c.percent.toString()])), locked: !!lockedUntil && lockedUntil > now, kpiPercent: s.kpiPercent.toString(), planUzs: s.planUzs === null ? null : Number(s.planUzs) })) };
  });
}

export async function saveRole(a: TillActor, id: unknown, raw: { name: unknown; discountLimitPct: unknown; flags: Record<string, unknown> }): Promise<TillResult> {
  const p = parseRolePerms(raw);
  if (!p.ok) return fail(p.errors);
  try {
    return await withDbContext(asStore(a), async (tx) => {
      if (id === "" || id === undefined || id === null) {
        const r = await tx.storeRole.create({ data: { storeId: a.storeId, ...p.value }, select: { id: true } });
        await audit(tx, a, "role.create", "storeRole", r.id, p.value);
        return { ok: true, id: r.id } as TillResult;
      }
      if (!isId(id)) return fail({ _form: "notFound" });
      const r = await tx.storeRole.updateMany({ where: { id, storeId: a.storeId }, data: p.value });
      if (r.count === 0) return fail({ _form: "notFound" });
      await audit(tx, a, "role.update", "storeRole", id, p.value);
      return { ok: true, id } as TillResult;
    });
  } catch (e) {
    if (isUnique(e)) return fail({ name: "taken" });
    throw e;
  }
}

/** Replaces a person's category percents; a category that does not exist is an error. */
async function writeCategoryKpi(tx: Tx, a: TillActor, staffId: string, list: { categoryId: string; hundredths: number }[]): Promise<boolean> {
  const known = await tx.category.count({ where: { id: { in: list.map((c) => c.categoryId) } } });
  if (known !== list.length) return false;
  await tx.storeStaffKpi.deleteMany({ where: { staffId, storeId: a.storeId } });
  await tx.storeStaffKpi.createMany({ data: list.map((c) => ({ staffId, categoryId: c.categoryId, storeId: a.storeId, percent: (c.hundredths / 100).toFixed(2) })) });
  return true;
}

export async function addStaff(a: TillActor, raw: unknown, pin: unknown): Promise<TillResult> {
  const p = parseStaffInput(raw);
  if (!p.ok) return fail(p.errors);
  const pinErr = typeof pin === "string" ? pinProblem(pin) : "format";
  if (pinErr) return fail({ pin: pinErr === "weak" ? "weakPin" : "pin" });
  const pinHash = await hashPin(pin as string);
  const { kpiHundredths, ...v } = p.value;
  try {
    return await withDbContext(asStore(a), async (tx) => {
      const s = await tx.storeStaff.create({ data: { storeId: a.storeId, ...v, kpiPercent: (kpiHundredths / 100).toFixed(2), planUzs: v.planUzs === null ? null : BigInt(v.planUzs), pinHash }, select: { id: true } });
      await audit(tx, a, "staff.create", "storeStaff", s.id, { name: v.name, roleId: v.roleId, payType: v.payType });
      return { ok: true, id: s.id } as TillResult;
    });
  } catch (e) {
    if (e instanceof Error && /role of another store/.test(e.message)) return fail({ roleId: "required" });
    throw e;
  }
}

export async function updateStaff(a: TillActor, id: unknown, raw: unknown, rawCategoryKpi?: unknown): Promise<TillResult> {
  if (!isId(id)) return fail({ _form: "notFound" });
  const categoryKpi = parseCategoryKpi(rawCategoryKpi);
  if (!categoryKpi) return fail({ categoryKpi: "invalid" });
  const p = parseStaffInput(raw);
  if (!p.ok) return fail(p.errors);
  const { kpiHundredths, ...v } = p.value;
  return withDbContext(asStore(a), async (tx) => {
    const r = await tx.storeStaff.updateMany({ where: { id, storeId: a.storeId }, data: { ...v, kpiPercent: (kpiHundredths / 100).toFixed(2), planUzs: v.planUzs === null ? null : BigInt(v.planUzs) } });
    if (r.count === 0) return fail({ _form: "notFound" });
    if (!(await writeCategoryKpi(tx, a, id, categoryKpi))) throw new Error("till: unknown category"); // rolls the update back
    await audit(tx, a, "staff.update", "storeStaff", id, { roleId: v.roleId, payType: v.payType, kpi: kpiHundredths, categoryKpi, base: v.baseSalaryUzs });
    return { ok: true, id } as TillResult;
  });
}

export async function setStaffActive(a: TillActor, id: unknown, active: boolean): Promise<TillResult> {
  if (!isId(id)) return fail({ _form: "notFound" });
  return withDbContext(asStore(a), async (tx) => {
    const r = await tx.storeStaff.updateMany({ where: { id, storeId: a.storeId }, data: { active } });
    if (r.count === 0) return fail({ _form: "notFound" });
    await audit(tx, a, active ? "staff.activate" : "staff.deactivate", "storeStaff", id, {});
    return { ok: true, id } as TillResult;
  });
}

export async function resetPin(a: TillActor, id: unknown, pin: unknown): Promise<TillResult> {
  if (!isId(id)) return fail({ _form: "notFound" });
  const pinErr = typeof pin === "string" ? pinProblem(pin) : "format";
  if (pinErr) return fail({ pin: pinErr === "weak" ? "weakPin" : "pin" });
  const pinHash = await hashPin(pin as string);
  return withDbContext(asStore(a), async (tx) => {
    const r = await tx.storeStaff.updateMany({ where: { id, storeId: a.storeId }, data: { pinHash, pinFailed: 0, lockedUntil: null } });
    if (r.count === 0) return fail({ _form: "notFound" });
    await audit(tx, a, "staff.pinReset", "storeStaff", id, {});
    return { ok: true, id } as TillResult;
  });
}

// ------------------------------------------------------------------ the till

/** People who may sell (or take returns) — names only; the till never shows pay or cost. */
export async function tillPeople(a: TillActor) {
  return withDbContext(asStore(a), async (tx) => {
    const rows = await tx.storeStaff.findMany({ where: { storeId: a.storeId, active: true, role: { archived: false } }, select: { id: true, name: true, role: { select: { canSell: true, canReturn: true, canDiscount: true, discountLimitPct: true } } }, orderBy: { name: "asc" } });
    return rows.map((r) => ({ id: r.id, name: r.name, canSell: r.role.canSell, canReturn: r.role.canReturn, discountLimitPct: r.role.canDiscount ? r.role.discountLimitPct : 0 }));
  });
}

export type TillItem = { variantId: string; title: LocalizedText; label: string; priceUzs: number; available: number | null; barcode: string | null; sku: string | null; /** Found by this unit's serial number (F40). */ serial: string | null };

/** Barcode or SKU exactly, otherwise words of the name (up to 20 results). */
export async function tillSearch(a: TillActor, raw: unknown): Promise<TillItem[]> {
  const q = typeof raw === "string" ? raw.trim().slice(0, 80) : "";
  if (q.length < 2) return [];
  return withDbContext(asStore(a), async (tx) => {
    const select = {
      id: true,
      size: true,
      color: true,
      sku: true,
      barcode: true,
      priceUzs: true,
      product: { select: { name: true, priceUzs: true, salePriceUzs: true, trackStock: true } },
    } satisfies Prisma.ProductVariantSelect;
    let rows = await tx.productVariant.findMany({ where: { storeId: a.storeId, archived: false, OR: [{ barcode: q }, { sku: q }] }, select, take: 20 });
    const typed = rows.length === 0 ? normalizeSerial(q) : null;
    // Only a unit that is on the shelf: not sold, not written off.
    const unit = typed ? await tx.productSerial.findFirst({ where: { storeId: a.storeId, serial: typed, active: true, sales: { none: { returnedAt: null } } }, select: { serial: true, variantId: true } }) : null;
    if (unit) rows = await tx.productVariant.findMany({ where: { id: unit.variantId, storeId: a.storeId, archived: false }, select });
    if (rows.length === 0) {
      const words = queryWords(q);
      const all = await tx.productVariant.findMany({ where: { storeId: a.storeId, archived: false }, select, take: 2000, orderBy: { createdAt: "desc" } });
      rows = all.filter((v) => matchesWords(searchKeyOf(v.product.name as LocalizedText, v.sku, v.barcode, v.size, v.color), words)).slice(0, 20);
    }
    const levels = await tx.stockLevel.findMany({ where: { variantId: { in: rows.map((r) => r.id) } }, select: { variantId: true, onHand: true, reserved: true } });
    return rows.map((v) => {
      const l = levels.find((x) => x.variantId === v.id);
      return {
        variantId: v.id,
        title: v.product.name as LocalizedText,
        label: variantLabel({ ...v, isDefault: false }),
        priceUzs: unitPrice(v.product, v),
        available: v.product.trackStock && l ? l.onHand - l.reserved : null,
        barcode: v.barcode,
        sku: v.sku,
        serial: unit?.serial ?? null,
      };
    });
  });
}

/**
 * "To'landi": checks the seller's PIN and limits, then writes the sale, its
 * lines, the stock going out and the KPI in one transaction. The same
 * idempotency key returns the first sale instead of making a second one.
 */
export async function tillSell(a: TillActor, raw: unknown): Promise<TillResult> {
  if (!a.enabled) return fail({ _form: "forbidden" });
  const p = parseTillSale(raw);
  if (!p.ok) return fail(p.errors);
  const sale = p.value;
  const existing = await findByKey(a, sale.idemKey);
  if (existing) return existing;
  const pin = await checkPin(a, sale.staffId, sale.pin);
  if (!pin.ok) return pin;
  const seller = pin.seller;
  if (!seller.role.canSell) return fail({ staffId: "cannotSell" });
  if (sale.discountPct > 0 && (!seller.role.canDiscount || sale.discountPct > seller.role.discountLimitPct)) return fail({ discountPct: "overLimit" });
  try {
    return await withDbContext(asStore(a), async (tx) => {
      const variants = await tx.productVariant.findMany({
        where: { id: { in: sale.lines.map((l) => l.variantId) }, storeId: a.storeId, archived: false },
        select: { id: true, productId: true, size: true, color: true, priceUzs: true, product: { select: { name: true, priceUzs: true, salePriceUzs: true, trackStock: true, categoryId: true } } },
      });
      if (variants.length !== sale.lines.length) return fail({ lines: "invalid" });
      const lines = sale.lines.map((l) => {
        const v = variants.find((x) => x.id === l.variantId)!;
        const unit = unitPrice(v.product, v);
        const own = v.product.categoryId ? seller.categoryKpi.get(v.product.categoryId) : undefined;
        return { v, qty: l.qty, serials: l.serials, id: randomUUID(), unit, line: unit * l.qty, own };
      });
      const subtotal = lines.reduce((s, l) => s + l.line, 0);
      const discount = discountFor(subtotal, sale.discountPct);
      const total = subtotal - discount;
      if (subtotal <= 0 || total <= 0 || subtotal > 2_000_000_000) return fail({ lines: "invalid" });
      // Only the customer's own one-time code links the sale to them (#94): a phone
      // number could be anybody's. A wrong code stops the sale, so nobody is told
      // "saved to your history" when it was not; a failed sale leaves the code usable.
      let customerId: string | null = null;
      if (sale.customerCode) {
        const [c] = await tx.$queryRaw<{ id: string | null }[]>`SELECT customer_till_claim(${a.storeId}::uuid, ${tillCodeHash(sale.customerCode)}) AS id`;
        if (!c?.id) return fail({ customerCode: "customerCode" });
        customerId = c.id;
      }
      const s = await tx.sale.create({
        data: {
          storeId: a.storeId,
          channel: "till",
          customerId,
          sellerId: a.userId,
          staffId: seller.id,
          paymentMethod: sale.method,
          subtotalUzs: subtotal,
          discountUzs: discount,
          totalUzs: total,
          idemKey: sale.idemKey,
          kpiPercent: (seller.kpiHundredths / 100).toFixed(2),
          kpiUzs: kpiForLines(lines.map((l) => ({ lineUzs: l.line, hundredths: l.own ?? seller.kpiHundredths })), total),
        },
        select: { id: true, seq: true },
      });
      await tx.saleItem.createMany({
        data: lines.map((l) => ({ id: l.id, saleId: s.id, storeId: a.storeId, productId: l.v.productId, variantId: l.v.id, title: (l.v.product.name as LocalizedText).uz ?? Object.values(l.v.product.name as LocalizedText)[0] ?? "—", variantLabel: variantLabel({ ...l.v, isDefault: false, sku: null }) || null, unitPriceUzs: l.unit, qty: l.qty, lineUzs: l.line, kpiPercent: l.own === undefined ? null : (l.own / 100).toFixed(2) })),
      });
      for (const l of lines) {
        if (l.v.product.trackStock) await moveStock(tx, { storeId: a.storeId, variantId: l.v.id, kind: "sale", qty: -l.qty, refType: "sale", refId: s.id, actorId: a.userId });
      }
      for (const l of lines.filter((x) => x.serials.length)) {
        const units = await tx.productSerial.findMany({ where: { storeId: a.storeId, variantId: l.v.id, serial: { in: l.serials }, active: true, sales: { none: { returnedAt: null } } }, select: { id: true, serial: true } });
        if (units.length !== l.serials.length) throw new SerialError(); // rolls the sale back
        await tx.serialSale.createMany({ data: units.map((u) => ({ storeId: a.storeId, serialId: u.id, serial: u.serial, saleItemId: l.id })) });
      }
      await audit(tx, a, "till.sale", "sale", s.id, { seq: s.seq.toString(), staff: seller.id, total, method: sale.method, discountPct: sale.discountPct, customer: customerId !== null });
      return { ok: true, id: s.id, seq: s.seq.toString(), totalUzs: total } as TillResult;
    });
  } catch (e) {
    if (e instanceof SerialError) return fail({ serials: "serial" });
    // The same key at the same moment: the first one won; answer with it.
    // No such sale: another till took the same numbered unit first.
    if (isUnique(e)) return (await findByKey(a, sale.idemKey)) ?? fail(sale.lines.some((l) => l.serials.length) ? { serials: "serial" } : { _form: "retry" });
    if (isNotEnough(e)) return fail({ lines: "notEnough" });
    throw e;
  }
}

/** A serial number that is not on this store's shelf (sold, written off, unknown). */
class SerialError extends Error {}

async function findByKey(a: TillActor, key: string): Promise<TillResult | null> {
  const s = await withDbContext(asStore(a), (tx) => tx.sale.findFirst({ where: { storeId: a.storeId, idemKey: key }, select: { id: true, seq: true, totalUzs: true } }));
  return s ? { ok: true, id: s.id, seq: s.seq.toString(), totalUzs: s.totalUzs } : null;
}

/** A till receipt for the return screen: its lines and how many can still go back. */
export async function tillReceipt(a: TillActor, rawSeq: unknown) {
  const seq = typeof rawSeq === "string" ? rawSeq.replace(/\D/g, "") : "";
  if (!seq || seq.length > 15) return null;
  return withDbContext(asStore(a), async (tx) => {
    const s = await tx.sale.findFirst({
      where: { storeId: a.storeId, channel: "till", seq: BigInt(seq) },
      select: { id: true, seq: true, createdAt: true, totalUzs: true, paymentMethod: true, items: { select: { id: true, title: true, variantLabel: true, qty: true, lineUzs: true, serials: { where: { returnedAt: null }, select: { serial: true } } }, orderBy: { id: "asc" } } },
    });
    if (!s) return null;
    const back = await tx.returnItem.groupBy({ by: ["saleItemId"], where: { ret: { saleId: s.id, status: { notIn: ["rejected", "withdrawn"] } } }, _sum: { qty: true } });
    return {
      id: s.id,
      seq: s.seq.toString(),
      createdAt: s.createdAt,
      totalUzs: s.totalUzs,
      paymentMethod: s.paymentMethod,
      items: s.items.map((i) => ({ ...i, serials: i.serials.map((x) => x.serial), returnable: i.qty - (back.find((b) => b.saleItemId === i.id)?._sum.qty ?? 0) })),
    };
  });
}

/**
 * A return at the counter: the person's PIN with the "returns" right; the money
 * goes back the way it came (cash, or the card terminal for card payments).
 */
export async function tillReturn(a: TillActor, raw: { seq: unknown; staffId: unknown; pin: unknown; reason: unknown; note: unknown; restock: unknown; qty: Record<string, unknown>; serials?: unknown }): Promise<TillResult> {
  if (!a.enabled) return fail({ _form: "forbidden" });
  const reason = RETURN_REASONS.find((r) => r === raw.reason);
  if (!reason) return fail({ reason: "required" });
  const wants = Object.entries(raw.qty)
    .map(([saleItemId, q]) => ({ saleItemId, qty: Number(q) }))
    .filter((w) => isId(w.saleItemId) && Number.isInteger(w.qty) && w.qty > 0 && w.qty <= 10_000);
  if (wants.length === 0) return fail({ lines: "noLines" });
  const pin = await checkPin(a, raw.staffId, raw.pin);
  if (!pin.ok) return pin;
  if (!pin.seller.role.canReturn) return fail({ staffId: "cannotReturn" });
  const note = typeof raw.note === "string" ? raw.note.trim().slice(0, 1000) : "";
  const restock = raw.restock === true || raw.restock === "on";
  const seq = typeof raw.seq === "string" ? raw.seq.replace(/\D/g, "") : "";
  if (!seq || seq.length > 15) return fail({ seq: "notFound" });
  const picked = new Set((Array.isArray(raw.serials) ? raw.serials.slice(0, 1000) : []).map(normalizeSerial));
  try {
    return await withDbContext(asStore(a), async (tx) => {
      const s = await tx.sale.findFirst({ where: { storeId: a.storeId, channel: "till", seq: BigInt(seq) }, select: { id: true, discountUzs: true, customerId: true, paymentMethod: true, items: { select: { id: true, qty: true, lineUzs: true, variantId: true, serials: { where: { returnedAt: null }, select: { id: true, serial: true, serialId: true } } } } } });
      if (!s) return fail({ seq: "notFound" });
      const plan = await planReturnLines(tx, s, wants);
      if (!plan.ok) return fail(plan.errors);
      // Which numbered units came back: all of them when the whole line does, otherwise the
      // picked ones; a line where some units have no number may come back without one.
      const units: { id: string; serialId: string }[] = [];
      for (const l of plan.lines) {
        const line = s.items.find((i) => i.id === l.saleItemId)!;
        const gone = await tx.returnItem.aggregate({ where: { saleItemId: line.id, ret: { status: { notIn: ["rejected", "withdrawn"] } } }, _sum: { qty: true } });
        const stay = line.qty - (gone._sum.qty ?? 0) - l.qty; // pieces the customer keeps
        const chosen = stay === 0 ? line.serials : line.serials.filter((x) => picked.has(x.serial));
        if (chosen.length > l.qty || line.serials.length - chosen.length > stay) return fail({ serials: "serialPick" });
        units.push(...chosen);
      }
      const method = refundMethodFor(s.paymentMethod);
      const ret = await tx.return.create({
        data: { storeId: a.storeId, saleId: s.id, customerId: s.customerId, staffId: pin.seller.id, reason, description: note.length >= 10 ? note : `${reason}: kassada qaytarildi`, refundUzs: plan.refundUzs },
        select: { id: true },
      });
      await tx.returnItem.createMany({ data: plan.lines.map((l) => ({ returnId: ret.id, storeId: a.storeId, saleItemId: l.saleItemId, qty: l.qty, amountUzs: l.amountUzs })) });
      const now = new Date();
      await tx.return.update({ where: { id: ret.id }, data: { status: "refunded", refundMethod: method, restock, decidedBy: a.userId, decidedAt: now, refundedAt: now } });
      if (restock) {
        const tracked = await tx.productVariant.findMany({ where: { id: { in: s.items.map((i) => i.variantId) }, product: { trackStock: true } }, select: { id: true } });
        for (const l of plan.lines) {
          const variantId = s.items.find((i) => i.id === l.saleItemId)!.variantId;
          if (tracked.some((t) => t.id === variantId)) await moveStock(tx, { storeId: a.storeId, variantId, kind: "return", qty: l.qty, refType: "return", refId: ret.id, actorId: a.userId });
        }
      }
      if (units.length) {
        await tx.serialSale.updateMany({ where: { id: { in: units.map((u) => u.id) } }, data: { returnedAt: now } });
        if (!restock) await tx.productSerial.updateMany({ where: { id: { in: units.map((u) => u.serialId) } }, data: { active: false } });
      }
      await audit(tx, a, "till.return", "return", ret.id, { seq, staff: pin.seller.id, refundUzs: plan.refundUzs, method, restock });
      return { ok: true, id: ret.id, refundUzs: plan.refundUzs, method } as TillResult;
    });
  } catch (e) {
    if (e instanceof Error && /return period is over/.test(e.message)) return fail({ _form: "periodOver" });
    if (e instanceof Error && /returns:|check_violation/.test(e.message)) return fail({ _form: "refused" });
    throw e;
  }
}

// ------------------------------------------------------------------ payroll (F42)

export type PayrollRow = { id: string; name: string; payType: string; salesUzs: number; returnsUzs: number; netUzs: number; salesCount: number; pay: PayLine };

/** The same report for a file; the download is written to the audit log (salaries). */
export async function payrollExport(a: TillActor, month: string): Promise<PayrollRow[] | null> {
  const rows = await payrollReport(a, month);
  if (rows) await withDbContext(asStore(a), (tx) => audit(tx, a, "payroll.export", "store", a.storeId, { month, rows: rows.length }));
  return rows;
}

/**
 * One month per person: till sales after discount, minus returns of their
 * sales made in the month, the KPI fixed on each sale minus the KPI share of
 * those returns, the fixed part and the plan bonus. Only the store sees it.
 */
export async function payrollReport(a: TillActor, month: string): Promise<PayrollRow[] | null> {
  const range = monthRange(month);
  if (!range) return null;
  return withDbContext(asStore(a), async (tx) => {
    const staff = await tx.storeStaff.findMany({ where: { storeId: a.storeId }, select: { id: true, name: true, payType: true, baseSalaryUzs: true, planUzs: true, bonusUzs: true, active: true }, orderBy: { name: "asc" } });
    const sales = await tx.sale.groupBy({ by: ["staffId"], where: { storeId: a.storeId, channel: "till", createdAt: { gte: range.from, lt: range.to } }, _sum: { totalUzs: true, kpiUzs: true }, _count: { _all: true } });
    const rets = await tx.return.findMany({
      where: { storeId: a.storeId, status: "refunded", refundedAt: { gte: range.from, lt: range.to }, sale: { channel: "till" } },
      select: { refundUzs: true, sale: { select: { staffId: true, kpiPercent: true } }, items: { select: { amountUzs: true, saleItem: { select: { kpiPercent: true } } } } },
    });
    const minus = new Map<string, { uzs: number; kpi: number }>();
    for (const r of rets) {
      const s = r.sale;
      if (!s.staffId) continue;
      const m = minus.get(s.staffId) ?? { uzs: 0, kpi: 0 };
      m.uzs += r.refundUzs;
      // The KPI goes back at the percent each returned line was sold with.
      const back = r.items.map((i) => ({ lineUzs: i.amountUzs, hundredths: percentHundredths((i.saleItem.kpiPercent ?? s.kpiPercent ?? "0").toString()) ?? 0 }));
      m.kpi += kpiForLines(back, r.refundUzs);
      minus.set(s.staffId, m);
    }
    return staff
      .filter((s) => s.active || sales.some((x) => x.staffId === s.id))
      .map((s) => {
        const got = sales.find((x) => x.staffId === s.id);
        const m = minus.get(s.id) ?? { uzs: 0, kpi: 0 };
        const salesUzs = got?._sum.totalUzs ?? 0;
        const netUzs = salesUzs - m.uzs;
        const pay = payFor({ payType: s.payType, baseSalaryUzs: s.baseSalaryUzs, planUzs: s.planUzs === null ? null : Number(s.planUzs), bonusUzs: s.bonusUzs }, netUzs, (got?._sum.kpiUzs ?? 0) - m.kpi);
        return { id: s.id, name: s.name, payType: s.payType, salesUzs, returnsUzs: m.uzs, netUzs, salesCount: got?._count._all ?? 0, pay };
      });
  });
}
