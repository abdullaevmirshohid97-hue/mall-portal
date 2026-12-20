import "server-only";
// Promo codes (Stage 4 B; PRD F27). Same shape as the other services:
// permission -> validation -> one transaction with the RLS context -> audit row.
//   cabinet: a store with the "promo codes" switch (F29) makes its own codes and
//            records a use at the till (online orders come in R2);
//   admin:   mall codes (valid in every store), switching any code off, stats;
//   site:    a code linked to a live promotion is shown on that promotion.
// The database keeps the counter honest: a redemption bumps it in a trigger and a
// CHECK refuses the use past the limit, so two tills cannot both take the last one.
import { Prisma } from "@/generated/prisma/client";
import type { FieldErrors } from "@/lib/catalog";
import { canPromotions } from "@/lib/permissions";
import { codeState, discountFor, normalizeCode, parsePromoCodeInput, type CodeState, type PromoKind } from "@/lib/promo-codes";
import type { Actor } from "./catalog";
import { withDbContext, withPublicDb } from "./db";
import type { TenantContext } from "./tenant";

export type CodeResult = { ok: true; id: string } | { ok: false; errors: FieldErrors };

/** Cabinet actor. Build it only from getTenant(). */
export type CodeActor = { userId: string; storeId: string; canPromoCode: boolean };

export function codeActor(t: TenantContext): CodeActor | null {
  return t.store ? { userId: t.session.userId, storeId: t.store.id, canPromoCode: t.perms.canPromoCode } : null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const fail = (errors: FieldErrors): CodeResult => ({ ok: false, errors });
const FORBIDDEN = fail({ _form: "forbidden" });
const NOT_FOUND = fail({ _form: "notFound" });
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
/** The biggest order a till may record: Int column, ~2.1 billion so'm. */
const MAX_ORDER_UZS = 2_000_000_000;

type Tx = Parameters<Parameters<typeof withDbContext>[1]>[0];
const tenantCtx = (a: CodeActor) => ({ userId: a.userId, storeIds: [a.storeId], isMallStaff: false });
const staffCtx = (a: Actor) => ({ userId: a.userId, storeIds: [], isMallStaff: true });

const codeSelect = {
  id: true,
  storeId: true,
  promotionId: true,
  code: true,
  kind: true,
  value: true,
  startsAt: true,
  endsAt: true,
  maxUses: true,
  uses: true,
  active: true,
  createdAt: true,
} satisfies Prisma.PromoCodeSelect;

export type CodeRecord = Prisma.PromoCodeGetPayload<{ select: typeof codeSelect }> & { state: CodeState };

const withState = (r: Prisma.PromoCodeGetPayload<{ select: typeof codeSelect }>, now: Date): CodeRecord => ({ ...r, state: codeState(r, now) });

async function audit(tx: Tx, actorId: string, storeId: string | null, action: string, entityId: string, before: unknown, after: unknown) {
  // createMany = plain INSERT: a store member may write audit rows but not read them back.
  await tx.auditLog.createMany({
    data: [
      {
        actorId,
        actorKind: "staff",
        action,
        entity: "promo_code",
        entityId,
        storeId,
        before: before === null ? Prisma.DbNull : json(before),
        after: after === null ? Prisma.DbNull : json(after),
      },
    ],
  });
}

function dbError(error: unknown): string | null {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return "codeTaken";
  const text = error instanceof Error ? `${error.message} ${String((error as { cause?: unknown }).cause ?? "")}` : "";
  if (/may not run promo codes/.test(text)) return "forbidden";
  if (/promo_codes_uses/.test(text)) return "codeUsedUp";
  if (/belongs to another store/.test(text)) return "codeNotHere";
  if (/not valid now/.test(text)) return "codeNotValid";
  if (/promo_codes_code_key|duplicate key/.test(text)) return "codeTaken";
  return null;
}

// ---------------------------------------------------------------- cabinet

/** The store's own codes, newest first. */
export async function listStoreCodes(a: CodeActor, now = new Date()): Promise<CodeRecord[]> {
  const rows = await withDbContext(tenantCtx(a), (tx) =>
    tx.promoCode.findMany({ where: { storeId: a.storeId }, select: codeSelect, orderBy: { createdAt: "desc" }, take: 300 }),
  );
  return rows.map((r) => withState(r, now));
}

export async function createStoreCode(a: CodeActor, raw: unknown, now = new Date()): Promise<CodeResult> {
  if (!a.canPromoCode) return FORBIDDEN;
  const parsed = parsePromoCodeInput(raw, now);
  if (!parsed.ok) return fail(parsed.errors);
  const v = parsed.value;
  try {
    return await withDbContext(tenantCtx(a), async (tx) => {
      if (v.promotionId) {
        const own = await tx.promotion.count({ where: { id: v.promotionId, storeId: a.storeId } });
        if (!own) return fail({ promotionId: "invalid" });
      }
      const row = await tx.promoCode.create({ data: { ...v, storeId: a.storeId, createdById: a.userId }, select: { id: true } });
      await audit(tx, a.userId, a.storeId, "promo_code.create", row.id, null, v);
      return { ok: true as const, id: row.id };
    });
  } catch (error) {
    const hit = dbError(error);
    if (hit === "codeTaken") return fail({ code: "codeTaken" });
    if (hit === "forbidden") return FORBIDDEN;
    throw error;
  }
}

/** Switch a code off (or on again); a used code keeps its history. */
export async function setStoreCodeActive(a: CodeActor, id: unknown, active: boolean): Promise<CodeResult> {
  if (!a.canPromoCode) return FORBIDDEN;
  if (!isId(id)) return NOT_FOUND;
  return withDbContext(tenantCtx(a), async (tx) => {
    const c = await tx.promoCode.findFirst({ where: { id, storeId: a.storeId }, select: { active: true } });
    if (!c) return NOT_FOUND;
    await tx.promoCode.update({ where: { id }, data: { active }, select: { id: true } });
    await audit(tx, a.userId, a.storeId, active ? "promo_code.on" : "promo_code.off", id, { active: c.active }, { active });
    return { ok: true as const, id };
  });
}

export type CodeCheck =
  | { ok: true; code: string; kind: PromoKind; value: number; mall: boolean; usesLeft: number | null; discountUzs: number | null }
  | { ok: false; error: string };

async function findUsable(tx: Tx, a: CodeActor, code: string, now: Date) {
  // RLS: the store sees its own codes and the mall's codes, nothing else.
  const c = await tx.promoCode.findUnique({ where: { code }, select: codeSelect });
  if (!c) return { error: "codeUnknown" as const };
  if (c.storeId && c.storeId !== a.storeId) return { error: "codeNotHere" as const };
  const state = codeState(c, now);
  if (state !== "active") return { error: `code_${state}` as const };
  return { code: c };
}

/** What the cashier sees before pressing "use": the discount, or why it does not work. */
export async function checkCode(a: CodeActor, rawCode: unknown, rawOrder?: unknown, now = new Date()): Promise<CodeCheck> {
  if (!a.canPromoCode) return { ok: false, error: "forbidden" };
  const code = normalizeCode(rawCode);
  if (!code) return { ok: false, error: "required" };
  const order = parseOrder(rawOrder);
  if (order === "invalid") return { ok: false, error: "orderInvalid" };
  return withDbContext(tenantCtx(a), async (tx) => {
    const found = await findUsable(tx, a, code, now);
    if ("error" in found) return { ok: false as const, error: found.error! };
    const c = found.code;
    return {
      ok: true as const,
      code: c.code,
      kind: c.kind,
      value: c.value,
      mall: c.storeId === null,
      usesLeft: c.maxUses === null ? null : c.maxUses - c.uses,
      discountUzs: order === null ? null : discountFor(c.kind, c.value, order),
    };
  });
}

function parseOrder(raw: unknown): number | null | "invalid" {
  if (raw === undefined || raw === null || raw === "") return null;
  const s = typeof raw === "number" ? String(raw) : typeof raw === "string" ? raw.replace(/[\s ]/g, "") : "x";
  if (!/^\d{1,10}$/.test(s)) return "invalid";
  const n = Number(s);
  return n > 0 && n <= MAX_ORDER_UZS ? n : "invalid";
}

/** Records one use at the till. The trigger re-checks dates, store and limit under a row lock. */
export async function redeemCode(a: CodeActor, rawCode: unknown, rawOrder?: unknown, now = new Date()): Promise<{ ok: true; id: string; discountUzs: number | null } | { ok: false; error: string }> {
  if (!a.canPromoCode) return { ok: false, error: "forbidden" };
  const code = normalizeCode(rawCode);
  if (!code) return { ok: false, error: "required" };
  const order = parseOrder(rawOrder);
  if (order === "invalid") return { ok: false, error: "orderInvalid" };
  try {
    return await withDbContext(tenantCtx(a), async (tx) => {
      const found = await findUsable(tx, a, code, now);
      if ("error" in found) return { ok: false as const, error: found.error! };
      const c = found.code;
      const discountUzs = order === null ? null : discountFor(c.kind, c.value, order);
      const row = await tx.promoRedemption.create({
        data: { codeId: c.id, storeId: a.storeId, channel: "till", orderUzs: order, discountUzs, redeemedById: a.userId },
        select: { id: true },
      });
      await audit(tx, a.userId, a.storeId, "promo_code.redeem", c.id, null, { redemptionId: row.id, orderUzs: order, discountUzs });
      return { ok: true as const, id: row.id, discountUzs };
    });
  } catch (error) {
    const hit = dbError(error);
    if (hit) return { ok: false, error: hit };
    throw error;
  }
}

export type RedemptionRow = { id: string; code: string; orderUzs: number | null; discountUzs: number | null; createdAt: Date };

/** The store's latest uses (its own codes and mall codes used in this store). */
export async function listStoreRedemptions(a: CodeActor, limit = 50): Promise<RedemptionRow[]> {
  const rows = await withDbContext(tenantCtx(a), (tx) =>
    tx.promoRedemption.findMany({
      where: { storeId: a.storeId },
      select: { id: true, orderUzs: true, discountUzs: true, createdAt: true, code: { select: { code: true } } },
      orderBy: { createdAt: "desc" },
      take: limit,
    }),
  );
  return rows.map((r) => ({ id: r.id, code: r.code.code, orderUzs: r.orderUzs, discountUzs: r.discountUzs, createdAt: r.createdAt }));
}

/** The store's promotions, to link a code to one (analytics: promotion -> sale). */
export async function listCodePromotionOptions(a: CodeActor) {
  return withDbContext(tenantCtx(a), (tx) =>
    tx.promotion.findMany({ where: { storeId: a.storeId, endsAt: { gt: new Date() } }, select: { id: true, title: true }, orderBy: { endsAt: "asc" } }),
  );
}

// ------------------------------------------------------------------ admin

export type AdminCode = CodeRecord & { storeName: unknown | null; discountTotal: number };

/** Every code with the store name and the discount given so far. Null = not allowed. */
export async function listAllCodes(a: Actor, now = new Date()): Promise<AdminCode[] | null> {
  if (!canPromotions(a.access, "view")) return null;
  return withDbContext(staffCtx(a), async (tx) => {
    const rows = await tx.promoCode.findMany({ select: codeSelect, orderBy: { createdAt: "desc" }, take: 500 });
    const ids = [...new Set(rows.map((r) => r.storeId).filter((s): s is string => Boolean(s)))];
    const stores = ids.length ? await tx.store.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
    const names = new Map(stores.map((s) => [s.id, s.name]));
    const sums = rows.length
      ? await tx.promoRedemption.groupBy({ by: ["codeId"], where: { codeId: { in: rows.map((r) => r.id) } }, _sum: { discountUzs: true } })
      : [];
    const sumById = new Map(sums.map((s) => [s.codeId, s._sum.discountUzs ?? 0]));
    return rows.map((r) => ({ ...withState(r, now), storeName: r.storeId ? (names.get(r.storeId) ?? null) : null, discountTotal: sumById.get(r.id) ?? 0 }));
  });
}

/** A mall code: valid in every store (a store still needs its switch on to accept it). */
export async function createMallCode(a: Actor, raw: unknown, now = new Date()): Promise<CodeResult> {
  if (!canPromotions(a.access, "edit")) return FORBIDDEN;
  const parsed = parsePromoCodeInput(raw, now);
  if (!parsed.ok) return fail(parsed.errors);
  const v = parsed.value;
  try {
    return await withDbContext(staffCtx(a), async (tx) => {
      if (v.promotionId) {
        const mall = await tx.promotion.count({ where: { id: v.promotionId, storeId: null } });
        if (!mall) return fail({ promotionId: "invalid" });
      }
      const row = await tx.promoCode.create({ data: { ...v, storeId: null, createdById: a.userId }, select: { id: true } });
      await audit(tx, a.userId, null, "promo_code.create", row.id, null, v);
      return { ok: true as const, id: row.id };
    });
  } catch (error) {
    if (dbError(error) === "codeTaken") return fail({ code: "codeTaken" });
    throw error;
  }
}

/** The mall switches any code off (a leaked code, a mistake) or on again. */
export async function setCodeActive(a: Actor, id: unknown, active: boolean): Promise<CodeResult> {
  if (!canPromotions(a.access, "edit")) return FORBIDDEN;
  if (!isId(id)) return NOT_FOUND;
  return withDbContext(staffCtx(a), async (tx) => {
    const c = await tx.promoCode.findUnique({ where: { id }, select: { active: true, storeId: true } });
    if (!c) return NOT_FOUND;
    await tx.promoCode.update({ where: { id }, data: { active }, select: { id: true } });
    await audit(tx, a.userId, c.storeId, active ? "promo_code.on" : "promo_code.off", id, { active: c.active }, { active });
    return { ok: true as const, id };
  });
}

export async function listMallPromotionOptions(a: Actor) {
  if (!canPromotions(a.access, "view")) return [];
  return withDbContext(staffCtx(a), (tx) =>
    tx.promotion.findMany({ where: { storeId: null, endsAt: { gt: new Date() } }, select: { id: true, title: true }, orderBy: { endsAt: "asc" } }),
  );
}

// ------------------------------------------------------------------- site

/** Codes to show on a live promotion's page (RLS: only active codes of a visible promotion). */
export async function codesForPromotion(promotionId: string): Promise<{ code: string; kind: PromoKind; value: number }[]> {
  if (!isId(promotionId)) return [];
  return withPublicDb(async (tx) => {
    const now = new Date();
    const rows = await tx.promoCode.findMany({
      where: { promotionId, active: true, startsAt: { lte: now }, endsAt: { gt: now } },
      select: { code: true, kind: true, value: true, uses: true, maxUses: true },
      orderBy: { createdAt: "asc" },
    });
    return rows.filter((r) => r.maxUses === null || r.uses < r.maxUses).map(({ code, kind, value }) => ({ code, kind, value }));
  });
}
