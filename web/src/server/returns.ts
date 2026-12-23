import "server-only";
// Returns and reviews (Stage 12; PRD F24, F25).
//   * Rules: the mall minimum (superadmin) and a store's longer rule.
//   * A customer asks to return lines of a collected order within the rule's
//     days (reason, words, one photo). The amount is computed here from what was
//     paid; the database checks it again and never lets an order give back more.
//   * The store accepts the goods (back on the shelf or not) and gives the money
//     back: cash at once, or the provider for a whole online order
//     (Click: reversal call from here; Payme: the store cancels the payment in
//     its Payme cabinet, Payme calls CancelTransaction, the webhook closes it).
//   * Reviews: one per collected order, by its customer; words wait for the mall.
import { randomUUID } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import type { FieldErrors, LocalizedText } from "@/lib/catalog";
import { clickAuthHeader } from "@/lib/fiscal";
import { canReview } from "@/lib/permissions";
import {
  RETURN_PHOTO_MAX_BYTES,
  RETURN_PHOTO_SIDE,
  REFUND_METHODS,
  authorName,
  averageRating,
  paidPerLine,
  parsePolicy,
  parseReply,
  parseReturnRequest,
  parseReview,
  refundForLine,
  returnDeadline,
  reviewStartsPublished,
  type RefundMethod,
} from "@/lib/returns";
import type { SiteCustomer } from "./customer-auth";
import { withDbContext, withPublicDb } from "./db";
import { removeReturnPhoto, writeReturnPhoto } from "./media";
import type { OrderActor } from "./orders";
import { keyAccepted } from "@/lib/payments";
import { decryptKey, refundPerformedPayment } from "./payments";
import { moveStock } from "./stock";

type Tx = Prisma.TransactionClient;
export type ReturnResult = { ok: true; id?: string } | { ok: false; errors: FieldErrors };
const fail = (errors: FieldErrors): ReturnResult => ({ ok: false, errors });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NUMBER = /^[0-9A-Z]{4}-[0-9A-Z]{4}$/;
const isId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const asCustomer = (c: SiteCustomer) => ({ userId: null, storeIds: [], isMallStaff: false, customerId: c.id });
const asStore = (a: { userId: string | null; storeId: string }) => ({ userId: a.userId, storeIds: [a.storeId], isMallStaff: false });
const asMall = (userId: string) => ({ userId, storeIds: [], isMallStaff: true });
const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
const LIVE = { notIn: ["rejected", "withdrawn"] };
const CLICK_API = () => (process.env.CLICK_MERCHANT_API_URL?.trim() || "https://api.click.uz/v2/merchant").replace(/\/$/, "");

/** A trigger said no (money, period, owner): shown as one form error. */
const isCheckViolation = (e: unknown) =>
  (e instanceof Prisma.PrismaClientKnownRequestError && (e.code === "P2010" || e.code === "P2004")) ||
  (e instanceof Error && /check_violation|23514|returns:|reviews:/.test(e.message));
const isUnique = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

async function audit(tx: Tx, actor: { id: string | null; kind: "staff" | "customer" | "system" }, storeId: string | null, action: string, entity: string, entityId: string, after: unknown) {
  await tx.auditLog.createMany({ data: [{ actorId: actor.id, actorKind: actor.kind, action, entity, entityId, storeId, after: json(after) }] });
}

// ------------------------------------------------------------------ rules

export type PolicyView = { mallDays: number; storeDays: number | null; days: number; mallTerms: LocalizedText; storeTerms: LocalizedText };

async function policyIn(tx: Tx, storeId: string | null): Promise<PolicyView> {
  const rows = await tx.returnPolicy.findMany({ where: { OR: [{ storeId: null }, ...(storeId ? [{ storeId }] : [])] }, select: { storeId: true, days: true, terms: true } });
  const mall = rows.find((r) => r.storeId === null);
  const own = rows.find((r) => r.storeId !== null);
  const mallDays = mall?.days ?? 0;
  return {
    mallDays,
    storeDays: own?.days ?? null,
    days: Math.max(mallDays, own?.days ?? 0),
    mallTerms: (mall?.terms ?? {}) as LocalizedText,
    storeTerms: (own?.terms ?? {}) as LocalizedText,
  };
}

/** The rule a visitor reads on the store page. */
export function publicPolicy(storeId: string): Promise<PolicyView> {
  return withPublicDb((tx) => policyIn(tx, storeId));
}

export function mallPolicy(userId: string): Promise<PolicyView> {
  return withDbContext(asMall(userId), (tx) => policyIn(tx, null));
}

export function storePolicy(a: OrderActor): Promise<PolicyView> {
  return withDbContext(asStore(a), (tx) => policyIn(tx, a.storeId));
}

/** The store's own rule: as long as the mall minimum or longer (F24). */
export async function saveStorePolicy(a: OrderActor, raw: unknown): Promise<ReturnResult> {
  const p = parsePolicy(raw);
  if (!p.ok) return fail(p.errors);
  return withDbContext(asStore(a), async (tx) => {
    const mall = await tx.returnPolicy.findFirst({ where: { storeId: null }, select: { days: true } });
    if (p.value.days < (mall?.days ?? 0)) return fail({ days: "belowMall" });
    const data = { days: p.value.days, terms: json(p.value.terms), updatedBy: a.userId };
    await tx.returnPolicy.upsert({ where: { storeId: a.storeId }, create: { storeId: a.storeId, ...data }, update: data });
    await audit(tx, { id: a.userId, kind: "staff" }, a.storeId, "returns.policy", "store", a.storeId, { days: p.value.days });
    return { ok: true } as ReturnResult;
  });
}

/** The mall minimum: superadmin only. Stores below it are lifted to it (the effective days take the larger). */
export async function saveMallPolicy(staff: { userId: string; isSuperadmin: boolean }, raw: unknown): Promise<ReturnResult> {
  if (!staff.isSuperadmin) return fail({ _form: "forbidden" });
  const p = parsePolicy(raw);
  if (!p.ok) return fail(p.errors);
  return withDbContext(asMall(staff.userId), async (tx) => {
    await tx.returnPolicy.updateMany({ where: { storeId: null }, data: { days: p.value.days, terms: json(p.value.terms), updatedBy: staff.userId } });
    await audit(tx, { id: staff.userId, kind: "staff" }, null, "returns.mallPolicy", "returnPolicy", "mall", { days: p.value.days });
    return { ok: true } as ReturnResult;
  });
}

// ------------------------------------------------------------------ amounts

type SaleLine = { id: string; qty: number; lineUzs: number; variantId: string };
export type PlannedLine = { saleItemId: string; orderItemId: string | null; qty: number; amountUzs: number };

/**
 * Money back for the wanted pieces of a sale, from what was paid (the sale's
 * discount spread over its lines) minus what live returns already took.
 * Shared by online returns and the till (Stage 13); the database checks it again.
 */
export async function planReturnLines(
  tx: Tx,
  sale: { id: string; discountUzs: number; items: SaleLine[] },
  wants: { saleItemId: string; orderItemId?: string | null; qty: number }[],
): Promise<{ ok: true; lines: PlannedLine[]; refundUzs: number } | { ok: false; errors: FieldErrors }> {
  const items = [...sale.items].sort((a, b) => (a.id < b.id ? -1 : 1));
  const paid = paidPerLine(items, sale.discountUzs);
  const before = await tx.returnItem.groupBy({ by: ["saleItemId"], where: { ret: { saleId: sale.id, status: LIVE } }, _sum: { qty: true } });
  const done = new Map(before.map((b) => [b.saleItemId, b._sum.qty ?? 0]));
  const lines: PlannedLine[] = [];
  for (const want of wants) {
    const idx = items.findIndex((i) => i.id === want.saleItemId);
    if (idx < 0 || lines.some((l) => l.saleItemId === want.saleItemId)) return { ok: false, errors: { lines: "invalid" } };
    const item = items[idx]!;
    const already = done.get(item.id) ?? 0;
    if (already + want.qty > item.qty) return { ok: false, errors: { lines: "tooManyPieces" } };
    lines.push({ saleItemId: item.id, orderItemId: want.orderItemId ?? null, qty: want.qty, amountUzs: refundForLine(paid[idx]!, item.qty, already, want.qty) });
  }
  const refundUzs = lines.reduce((s, l) => s + l.amountUzs, 0);
  if (refundUzs <= 0) return { ok: false, errors: { lines: "invalid" } };
  return { ok: true, lines, refundUzs };
}

// ------------------------------------------------------------------ the customer

export type AfterSaleLine = { itemId: string; title: unknown; variantLabel: string | null; qty: number; returnable: number };
export type AfterSale = {
  deadline: Date;
  open: boolean;
  days: number;
  lines: AfterSaleLine[];
  returns: { id: string; status: string; reason: string; refundUzs: number; refundMethod: string | null; decisionNote: string | null; createdAt: Date; hasPhoto: boolean; items: { orderItemId: string | null; qty: number }[] }[];
  review: { rating: number; body: string | null; status: string; reply: string | null } | null;
};

/** Returns and the review of one of the customer's collected orders (null if not collected). */
export async function customerAfterSale(c: SiteCustomer, number: string, now = new Date()): Promise<AfterSale | null> {
  if (!NUMBER.test(number)) return null;
  return withDbContext(asCustomer(c), async (tx) => {
    const o = await tx.order.findFirst({
      where: { number, customerId: c.id, status: "picked_up" },
      select: { id: true, storeId: true, pickedUpAt: true, items: { select: { id: true, title: true, variantLabel: true, qty: true }, orderBy: { id: "asc" } } },
    });
    if (!o?.pickedUpAt) return null;
    const policy = await policyIn(tx, o.storeId);
    const returns = await tx.return.findMany({
      where: { orderId: o.id },
      select: { id: true, status: true, reason: true, refundUzs: true, refundMethod: true, decisionNote: true, createdAt: true, photoId: true, items: { select: { orderItemId: true, qty: true } } },
      orderBy: { createdAt: "desc" },
    });
    const back = new Map<string, number>();
    for (const r of returns) if (r.status !== "rejected" && r.status !== "withdrawn") for (const i of r.items) if (i.orderItemId) back.set(i.orderItemId, (back.get(i.orderItemId) ?? 0) + i.qty);
    const review = await tx.review.findUnique({ where: { orderId: o.id }, select: { rating: true, body: true, status: true, reply: true } });
    const deadline = returnDeadline(o.pickedUpAt, policy.days);
    return {
      deadline,
      days: policy.days,
      open: now <= deadline,
      lines: o.items.map((i) => ({ itemId: i.id, title: i.title, variantLabel: i.variantLabel, qty: i.qty, returnable: i.qty - (back.get(i.id) ?? 0) })),
      returns: returns.map(({ photoId, ...r }) => ({ ...r, hasPhoto: !!photoId })),
      review,
    };
  });
}

/** A return request. The photo (optional) is already made small by the browser. */
export async function requestReturn(c: SiteCustomer, raw: { number: unknown; reason: unknown; description: unknown; qty: Record<string, unknown> }, photo: Buffer | null): Promise<ReturnResult> {
  const p = parseReturnRequest(raw);
  if (!p.ok) return fail(p.errors);
  const req = p.value;
  let photoId: string | null = null;
  if (photo && photo.byteLength > 0) {
    photoId = randomUUID();
    const w = await writeReturnPhoto(photoId, photo, RETURN_PHOTO_MAX_BYTES, RETURN_PHOTO_SIDE);
    if (!w.ok) return fail({ photo: w.error });
  }
  try {
    const r = await withDbContext(asCustomer(c), async (tx) => {
      const o = await tx.order.findFirst({
        where: { number: req.number, customerId: c.id },
        select: { id: true, storeId: true, status: true, pickedUpAt: true, items: { select: { id: true, variantId: true } } },
      });
      if (!o) return fail({ _form: "notFound" });
      if (o.status !== "picked_up" || !o.pickedUpAt) return fail({ _form: "notCollected" });
      const policy = await policyIn(tx, o.storeId);
      if (new Date() > returnDeadline(o.pickedUpAt, policy.days)) return fail({ _form: "periodOver" });
      const open = await tx.return.count({ where: { orderId: o.id, status: "requested" } });
      if (open > 0) return fail({ _form: "alreadyRequested" });

      // The handed-over order's sale (Stage 13: returns point at the sale).
      const sale = await tx.sale.findUnique({ where: { orderId: o.id }, select: { id: true, discountUzs: true, items: { select: { id: true, qty: true, lineUzs: true, variantId: true } } } });
      if (!sale) return fail({ _form: "notCollected" });
      const wants: { saleItemId: string; orderItemId: string; qty: number }[] = [];
      for (const want of req.lines) {
        const oi = o.items.find((i) => i.id === want.itemId);
        const si = oi && sale.items.find((i) => i.variantId === oi.variantId);
        if (!oi || !si) return fail({ lines: "invalid" });
        wants.push({ saleItemId: si.id, orderItemId: oi.id, qty: want.qty });
      }
      const plan = await planReturnLines(tx, sale, wants);
      if (!plan.ok) return fail(plan.errors);
      const refundUzs = plan.refundUzs;

      const ret = await tx.return.create({
        data: { storeId: o.storeId, orderId: o.id, customerId: c.id, saleId: sale.id, reason: req.reason, description: req.description, photoId, refundUzs },
        select: { id: true },
      });
      await tx.returnItem.createMany({ data: plan.lines.map((l) => ({ ...l, returnId: ret.id, storeId: o.storeId })) });
      await audit(tx, { id: c.id, kind: "customer" }, o.storeId, "return.request", "return", ret.id, { order: req.number, refundUzs, reason: req.reason });
      return { ok: true, id: ret.id } as ReturnResult;
    });
    if (!r.ok && photoId) await removeReturnPhoto(photoId);
    return r;
  } catch (e) {
    if (photoId) await removeReturnPhoto(photoId);
    if (isCheckViolation(e)) return fail({ _form: "refused" });
    throw e;
  }
}

/** The customer changes their mind while the store has not decided yet. */
export async function withdrawReturn(c: SiteCustomer, id: unknown): Promise<ReturnResult> {
  if (!isId(id)) return fail({ _form: "notFound" });
  return withDbContext(asCustomer(c), async (tx) => {
    const r = await tx.return.updateMany({ where: { id, customerId: c.id, status: "requested" }, data: { status: "withdrawn" } });
    if (r.count === 0) return fail({ _form: "notPending" });
    await audit(tx, { id: c.id, kind: "customer" }, null, "return.withdraw", "return", id, {});
    return { ok: true } as ReturnResult;
  });
}

/** Stars (and words) for a collected order: only by its customer, once. */
export async function submitReview(c: SiteCustomer, raw: unknown): Promise<ReturnResult> {
  const p = parseReview(raw);
  if (!p.ok) return fail(p.errors);
  try {
    return await withDbContext(asCustomer(c), async (tx) => {
      const o = await tx.order.findFirst({ where: { number: p.value.number, customerId: c.id }, select: { id: true, storeId: true, status: true, contactName: true } });
      if (!o) return fail({ _form: "notFound" });
      if (o.status !== "picked_up") return fail({ _form: "notCollected" });
      const status = reviewStartsPublished(p.value.body) ? "published" : "pending";
      const r = await tx.review.create({
        data: { storeId: o.storeId, orderId: o.id, customerId: c.id, authorName: authorName(o.contactName), rating: p.value.rating, body: p.value.body, status },
        select: { id: true },
      });
      await audit(tx, { id: c.id, kind: "customer" }, o.storeId, "review.create", "review", r.id, { rating: p.value.rating, status });
      return { ok: true, id: r.id } as ReturnResult;
    });
  } catch (e) {
    if (isUnique(e)) return fail({ _form: "alreadyReviewed" });
    if (isCheckViolation(e)) return fail({ _form: "refused" });
    throw e;
  }
}

// ------------------------------------------------------------------ the store

export type StoreReturnFilter = "open" | "done";

const storeReturnSelect = {
  id: true,
  status: true,
  reason: true,
  description: true,
  photoId: true,
  refundUzs: true,
  refundMethod: true,
  restock: true,
  decisionNote: true,
  createdAt: true,
  decidedAt: true,
  refundedAt: true,
  orderId: true,
  saleId: true,
  staffId: true,
  // Only ONE relation per query inside a transaction (Prisma would run several
  // in parallel on one connection; pg warns, pg@9 refuses). The rest is read below.
  items: { select: { qty: true, amountUzs: true, saleItem: { select: { title: true, variantLabel: true } } } },
} satisfies Prisma.ReturnSelect;

type OrderBrief = { number: string; contactName: string; contactPhone: string; payMode: string; provider: string | null; totalUzs: number; pickedUpAt: Date | null };
export type StoreReturn = Prisma.ReturnGetPayload<{ select: typeof storeReturnSelect }> & {
  order: OrderBrief | null;
  sale: { seq: bigint; paymentMethod: string };
  staff: { name: string } | null;
  providerOk: boolean;
};

export async function listStoreReturns(a: OrderActor, filter: StoreReturnFilter = "open"): Promise<StoreReturn[]> {
  return withDbContext(asStore(a), async (tx) => {
    const rows = await tx.return.findMany({
      where: { storeId: a.storeId, status: { in: filter === "open" ? ["requested", "approved"] : ["refunded", "rejected", "withdrawn"] } },
      select: storeReturnSelect,
      orderBy: filter === "open" ? { createdAt: "asc" } : { updatedAt: "desc" },
      take: 200,
    });
    const orderIds = rows.flatMap((r) => (r.orderId ? [r.orderId] : []));
    const orders = await tx.order.findMany({ where: { id: { in: orderIds } }, select: { id: true, number: true, contactName: true, contactPhone: true, payMode: true, provider: true, totalUzs: true, pickedUpAt: true } });
    const sales = await tx.sale.findMany({ where: { id: { in: rows.map((r) => r.saleId) } }, select: { id: true, seq: true, paymentMethod: true } });
    const staff = await tx.storeStaff.findMany({ where: { id: { in: rows.flatMap((r) => (r.staffId ? [r.staffId] : [])) } }, select: { id: true, name: true } });
    const out: StoreReturn[] = [];
    for (const r of rows) {
      const o = orders.find((x) => x.id === r.orderId) ?? null;
      const sale = sales.find((x) => x.id === r.saleId)!;
      out.push({
        ...r,
        order: o,
        sale: { seq: sale.seq, paymentMethod: sale.paymentMethod },
        staff: staff.find((x) => x.id === r.staffId) ?? null,
        providerOk: r.status === "requested" ? await providerRefundOk(tx, r.id) : false,
      });
    }
    return out;
  });
}

/** How many requests wait for the store (for the cabinet's menu and home). */
export async function storeReturnsWaiting(a: OrderActor): Promise<number> {
  return withDbContext(asStore(a), (tx) => tx.return.count({ where: { storeId: a.storeId, status: "requested" } }));
}

/**
 * The provider can only give back a whole payment: allowed when the order was
 * paid online through Payme or Click and this return is the whole paid amount.
 * ASSUMPTION #93: a part of an online order is given back in cash.
 */
async function providerRefundOk(tx: Tx, returnId: string): Promise<boolean> {
  const r = await tx.return.findUnique({ where: { id: returnId }, select: { orderId: true, refundUzs: true, order: { select: { payMode: true, provider: true, sale: { select: { totalUzs: true } } } } } });
  if (!r?.order || r.order.payMode !== "online" || (r.order.provider !== "payme" && r.order.provider !== "click")) return false;
  if (r.refundUzs !== r.order.sale?.totalUzs) return false;
  const others = await tx.return.count({ where: { orderId: r.orderId, id: { not: returnId }, status: LIVE } });
  if (others > 0) return false;
  const paid = await tx.payment.count({ where: { orderId: r.orderId, status: "paid" } });
  return paid === 1;
}

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

/**
 * The store has the goods back. `cash`: the money is given at the counter now
 * (status refunded). `provider`: Click is asked to reverse the payment here;
 * Payme is cancelled by the store in its Payme cabinet (the webhook finishes it).
 */
export async function approveReturn(a: OrderActor, id: unknown, rawMethod: unknown, rawRestock: unknown, fetcher: Fetcher = fetch): Promise<ReturnResult> {
  if (!a.enabled) return fail({ _form: "forbidden" });
  if (!isId(id)) return fail({ _form: "notFound" });
  const method = REFUND_METHODS.find((m) => m === rawMethod) as RefundMethod | undefined;
  if (!method) return fail({ method: "required" });
  const restock = rawRestock === true || rawRestock === "on" || rawRestock === "true";
  let provider: string | null = null;
  try {
    const r = await withDbContext(asStore(a), async (tx) => {
      const ret = await tx.return.findFirst({ where: { id, storeId: a.storeId }, select: { id: true, status: true, orderId: true, refundUzs: true, order: { select: { number: true, provider: true } }, items: { select: { qty: true, saleItem: { select: { variantId: true, product: { select: { trackStock: true } } } } } } } });
      // Till returns are settled at the till (Stage 13), not here.
      if (!ret?.order) return fail({ _form: "notFound" });
      if (ret.status !== "requested") return fail({ _form: "notPending" });
      if (method === "provider" && !(await providerRefundOk(tx, ret.id))) return fail({ method: "providerNotPossible" });
      const now = new Date();
      const moved = await tx.return.updateMany({
        where: { id: ret.id, status: "requested" },
        data: method === "cash" ? { status: "refunded", refundMethod: "cash", restock, decidedBy: a.userId, decidedAt: now, refundedAt: now } : { status: "approved", refundMethod: "provider", restock, decidedBy: a.userId, decidedAt: now },
      });
      if (moved.count === 0) return fail({ _form: "notPending" });
      if (restock) {
        for (const line of ret.items) {
          if (!line.saleItem.product.trackStock) continue;
          await moveStock(tx, { storeId: a.storeId, variantId: line.saleItem.variantId, kind: "return", qty: line.qty, refType: "return", refId: ret.id, actorId: a.userId });
        }
      }
      await audit(tx, { id: a.userId, kind: "staff" }, a.storeId, "return.approve", "return", ret.id, { order: ret.order.number, method, restock, refundUzs: ret.refundUzs });
      provider = method === "provider" ? ret.order.provider : null;
      return { ok: true, id: ret.id } as ReturnResult;
    });
    if (r.ok && provider === "click") await clickRefund(a, id, fetcher);
    return r;
  } catch (e) {
    if (isCheckViolation(e)) return fail({ _form: "refused" });
    throw e;
  }
}

export async function rejectReturn(a: OrderActor, id: unknown, rawNote: unknown): Promise<ReturnResult> {
  if (!a.enabled) return fail({ _form: "forbidden" });
  if (!isId(id)) return fail({ _form: "notFound" });
  const note = typeof rawNote === "string" ? rawNote.trim().slice(0, 300) : "";
  if (note.length < 3) return fail({ note: "reasonRequired" });
  return withDbContext(asStore(a), async (tx) => {
    const r = await tx.return.updateMany({ where: { id, storeId: a.storeId, status: "requested" }, data: { status: "rejected", decisionNote: note, decidedBy: a.userId, decidedAt: new Date() } });
    if (r.count === 0) return fail({ _form: "notPending" });
    await audit(tx, { id: a.userId, kind: "staff" }, a.storeId, "return.reject", "return", id, { note });
    return { ok: true } as ReturnResult;
  });
}

/**
 * Click reversal of the order's payment (ASSUMPTION #93: DELETE
 * payment/reversal/{service_id}/{payment_id}, same Auth header as the fiscal
 * calls; check in the Click sandbox). On success the payment and the return
 * close in one transaction; on failure the return stays "approved" with a retry.
 */
type ClickCred = { id: string; status: string; graceUntil: Date | null; secretCiphertext: string; masterKeyId: string; storeId: string; provider: string; publicConfig: unknown };

/**
 * The key a refund call is signed with: the payment's own key while it is still
 * accepted, otherwise the store's active Click key. A revoked key stops everything (S11).
 */
async function clickRefundKey(tx: Tx, storeId: string, own: ClickCred): Promise<ClickCred | null> {
  if (keyAccepted(own, new Date())) return own;
  return tx.paymentCredential.findFirst({
    where: { storeId, provider: "click", status: "active" },
    select: { id: true, status: true, graceUntil: true, secretCiphertext: true, masterKeyId: true, storeId: true, provider: true, publicConfig: true },
  });
}

/** Click's reversal call for one performed payment. */
async function clickReversal(cred: ClickCred, clickPaymentId: string, fetcher: Fetcher): Promise<{ ok: boolean; note: string }> {
  const cfg = cred.publicConfig as { serviceId?: string; merchantUserId?: string };
  if (!cfg.serviceId || !cfg.merchantUserId) return { ok: false, note: "key has no serviceId or merchantUserId" };
  try {
    const res = await fetcher(`${CLICK_API()}/payment/reversal/${encodeURIComponent(cfg.serviceId)}/${encodeURIComponent(clickPaymentId)}`, {
      method: "DELETE",
      headers: { Accept: "application/json", "Content-Type": "application/json", Auth: clickAuthHeader(cfg.merchantUserId, decryptKey(cred), Date.now() / 1000) },
      signal: AbortSignal.timeout(15_000),
      redirect: "error",
    });
    const j = (await res.json().catch(() => null)) as { error_code?: number; error_note?: string } | null;
    return { ok: res.ok && j?.error_code === 0, note: `HTTP ${res.status} ${j?.error_code ?? ""} ${String(j?.error_note ?? "").slice(0, 200)}`.trim() };
  } catch (e) {
    return { ok: false, note: e instanceof Error ? e.message.slice(0, 200) : "network" };
  }
}

const CLICK_PAYMENT_SELECT = { id: true, credential: true, transactions: { where: { state: 2 }, select: { providerTxnId: true }, take: 1 } } as const;

export async function clickRefund(a: OrderActor, id: string, fetcher: Fetcher = fetch): Promise<ReturnResult> {
  const found = await withDbContext(asStore(a), async (tx) => {
    const ret = await tx.return.findFirst({ where: { id, storeId: a.storeId, status: "approved", refundMethod: "provider" }, select: { orderId: true, order: { select: { provider: true } } } });
    if (!ret?.orderId || ret.order?.provider !== "click") return null;
    const pay = await tx.payment.findFirst({ where: { orderId: ret.orderId, status: "paid", provider: "click" }, select: CLICK_PAYMENT_SELECT });
    if (!pay?.transactions[0]) return null;
    return { paymentId: pay.id, cred: await clickRefundKey(tx, a.storeId, pay.credential), clickPaymentId: pay.transactions[0].providerTxnId };
  });
  if (!found) return fail({ _form: "notPending" });
  const call = found.cred ? await clickReversal(found.cred, found.clickPaymentId, fetcher) : { ok: false, note: "no accepted Click key" };
  return withDbContext(asStore(a), async (tx) => {
    if (!call.ok) {
      await audit(tx, { id: a.userId, kind: "staff" }, a.storeId, "return.providerFailed", "return", id, { note: call.note });
      return fail({ _form: "providerFailed" });
    }
    // Marks the payment refunded; orderRefunded (order-hooks) then closes this return.
    await refundPerformedPayment(tx, a.storeId, "click", found.paymentId, 5);
    return { ok: true, id } as ReturnResult;
  });
}

/**
 * The store cannot fulfil an order the customer already paid by Click (damaged,
 * sold out): the money goes back through Click and the order is cancelled with
 * its stock freed (orderRefunded). Payme orders are cancelled in the Payme
 * cabinet (its webhook does the same); ATMOS has no refund call yet (#89).
 */
export async function refundUnfulfilledOrder(a: OrderActor, orderId: string, reason: string, fetcher: Fetcher = fetch): Promise<ReturnResult> {
  const found = await withDbContext(asStore(a), async (tx) => {
    const o = await tx.order.findFirst({ where: { id: orderId, storeId: a.storeId }, select: { id: true, number: true, status: true, paidAt: true, provider: true } });
    if (!o?.paidAt || !["new", "ready"].includes(o.status)) return { error: "notCancellable" as const };
    if (o.provider !== "click") return { error: o.provider === "payme" ? ("paidPayme" as const) : ("paidManual" as const) };
    const pay = await tx.payment.findFirst({ where: { orderId: o.id, status: "paid", provider: "click" }, select: CLICK_PAYMENT_SELECT });
    if (!pay?.transactions[0]) return { error: "notCancellable" as const };
    return { number: o.number, paymentId: pay.id, cred: await clickRefundKey(tx, a.storeId, pay.credential), clickPaymentId: pay.transactions[0].providerTxnId };
  });
  if ("error" in found) return fail({ _form: found.error! });
  const call = found.cred ? await clickReversal(found.cred, found.clickPaymentId, fetcher) : { ok: false, note: "no accepted Click key" };
  return withDbContext(asStore(a), async (tx) => {
    if (!call.ok) {
      await audit(tx, { id: a.userId, kind: "staff" }, a.storeId, "order.refundFailed", "order", orderId, { note: call.note });
      return fail({ _form: "providerFailed" });
    }
    // Click already returned the money. If the order was handed over meanwhile
    // (the HTTP call cannot hold a lock), say so in the audit log for the store.
    const now = await tx.$queryRaw<{ status: string }[]>`SELECT status FROM orders WHERE id = ${orderId}::uuid FOR UPDATE`;
    await refundPerformedPayment(tx, a.storeId, "click", found.paymentId, 5);
    const action = now[0]?.status === "picked_up" ? "order.refundAfterHandover" : "order.refundCancel";
    await audit(tx, { id: a.userId, kind: "staff" }, a.storeId, action, "order", orderId, { number: found.number, reason });
    return { ok: true, id: orderId } as ReturnResult;
  });
}

// ------------------------------------------------------------------ reviews: store and mall

const reviewSelect = {
  id: true,
  rating: true,
  body: true,
  status: true,
  authorName: true,
  hideReason: true,
  reply: true,
  repliedAt: true,
  createdAt: true,
  order: { select: { number: true } },
} satisfies Prisma.ReviewSelect;

export async function listStoreReviews(a: { userId: string; storeId: string }) {
  return withDbContext(asStore(a), (tx) => tx.review.findMany({ where: { storeId: a.storeId }, select: reviewSelect, orderBy: { createdAt: "desc" }, take: 200 }));
}

export async function replyToReview(a: { userId: string; storeId: string }, id: unknown, raw: unknown): Promise<ReturnResult> {
  if (!isId(id)) return fail({ _form: "notFound" });
  const reply = parseReply(raw);
  if (!reply) return fail({ reply: "invalid" });
  return withDbContext(asStore(a), async (tx) => {
    const r = await tx.review.updateMany({ where: { id, storeId: a.storeId }, data: { reply, repliedBy: a.userId, repliedAt: new Date() } });
    if (r.count === 0) return fail({ _form: "notFound" });
    await audit(tx, { id: a.userId, kind: "staff" }, a.storeId, "review.reply", "review", id, { length: reply.length });
    return { ok: true } as ReturnResult;
  });
}

type MallActor = { userId: string; access: Parameters<typeof canReview>[0] };

/** Reviews with words waiting for the mall, oldest first. Null = not allowed. */
export async function reviewQueue(a: MallActor) {
  if (!canReview(a.access)) return null;
  return withDbContext(asMall(a.userId), async (tx) => {
    const rows = await tx.review.findMany({ where: { status: "pending" }, select: { ...reviewSelect, store: { select: { name: true } } }, orderBy: { createdAt: "asc" }, take: 100 });
    return rows;
  });
}

export async function moderateReview(a: MallActor, id: unknown, action: unknown, rawReason: unknown): Promise<ReturnResult> {
  if (!canReview(a.access)) return fail({ _form: "forbidden" });
  if (!isId(id)) return fail({ _form: "notFound" });
  if (action !== "publish" && action !== "hide") return fail({ _form: "invalid" });
  const reason = typeof rawReason === "string" ? rawReason.trim().slice(0, 300) : "";
  if (action === "hide" && reason.length < 3) return fail({ reason: "reasonRequired" });
  return withDbContext(asMall(a.userId), async (tx) => {
    const r = await tx.review.updateMany({
      where: { id, status: action === "publish" ? { in: ["pending", "hidden"] } : { in: ["pending", "published"] } },
      data: action === "publish" ? { status: "published", hideReason: null, moderatedBy: a.userId, moderatedAt: new Date() } : { status: "hidden", hideReason: reason, moderatedBy: a.userId, moderatedAt: new Date() },
    });
    if (r.count === 0) return fail({ _form: "notPending" });
    await audit(tx, { id: a.userId, kind: "staff" }, null, `review.${action}`, "review", id, action === "hide" ? { reason } : {});
    return { ok: true } as ReturnResult;
  });
}

/** Mall overview: the latest returns of every store (relations read one after the other). */
export async function mallReturns(userId: string) {
  return withDbContext(asMall(userId), async (tx) => {
    const rows = await tx.return.findMany({
      select: { id: true, status: true, reason: true, refundUzs: true, refundMethod: true, createdAt: true, storeId: true, orderId: true, saleId: true },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    const stores = await tx.store.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.storeId))] } }, select: { id: true, name: true } });
    const orders = await tx.order.findMany({ where: { id: { in: rows.flatMap((r) => (r.orderId ? [r.orderId] : [])) } }, select: { id: true, number: true } });
    const sales = await tx.sale.findMany({ where: { id: { in: rows.map((r) => r.saleId) } }, select: { id: true, seq: true } });
    return rows.map((r) => ({
      ...r,
      store: { name: stores.find((x) => x.id === r.storeId)?.name ?? {} },
      order: orders.find((x) => x.id === r.orderId) ?? null,
      sale: { seq: sales.find((x) => x.id === r.saleId)?.seq ?? BigInt(0) },
    }));
  });
}

// ------------------------------------------------------------------ the public store page

export type StoreRating = { average: number | null; count: number; reviews: { id: string; rating: number; body: string | null; authorName: string; reply: string | null; createdAt: Date }[] };

export async function storeRating(storeId: string): Promise<StoreRating> {
  return withPublicDb(async (tx) => {
    const where = { storeId, status: "published" };
    const agg = await tx.review.aggregate({ where, _sum: { rating: true }, _count: { _all: true } });
    const reviews = await tx.review.findMany({ where, select: { id: true, rating: true, body: true, authorName: true, reply: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 10 });
    return { average: averageRating(agg._sum.rating ?? 0, agg._count._all), count: agg._count._all, reviews };
  });
}

/** The return photo, if this viewer may see it: its customer, its store, or the mall. */
export async function returnPhotoFor(viewer: { customerId?: string; storeId?: string; userId?: string; mall?: boolean }, id: string): Promise<string | null> {
  if (!isId(id)) return null;
  const ctx = viewer.mall
    ? asMall(viewer.userId!)
    : viewer.storeId
      ? asStore({ userId: viewer.userId ?? null, storeId: viewer.storeId })
      : { userId: null, storeIds: [], isMallStaff: false, customerId: viewer.customerId ?? null };
  const r = await withDbContext(ctx, (tx) => tx.return.findFirst({ where: { id }, select: { photoId: true } }));
  return r?.photoId ?? null;
}
