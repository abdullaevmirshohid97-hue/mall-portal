import "server-only";
// Orders (Stage 10; PRD F23, F26, F27): the customer's cart, checkout and order
// pages; the store's "Buyurtmalar"; the clean-up of orders nobody paid or collected.
// Prices and discounts are always computed here from the database, never taken
// from the browser (S14). Stock moves only through moveStock().
import { randomBytes, timingSafeEqual } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import type { FieldErrors, LocalizedText } from "@/lib/catalog";
import { HANDOVER_METHODS, type PublicVariant } from "@/lib/cart";
import { fiscalReady } from "@/lib/fiscal";
import { ONLINE_HOLD_MIN, PICKUP_HOLD_HOURS, nextStep, orderNumber, parseCart, parseCheckout, pickupCode, unitPrice, type CartLine, type OrderStatus } from "@/lib/orders";
import { PROVIDERS, type Provider } from "@/lib/payments";
import { discountFor, normalizeCode } from "@/lib/promo-codes";
import { siteOrigin } from "@/lib/routing";
import { variantLabel } from "@/lib/stock";
import type { StorePerms } from "@/lib/store-perms";
import { customerSecret, type SiteCustomer } from "./customer-auth";
import { withDbContext, withPublicDb } from "./db";
import { releaseOrderStock } from "./order-hooks";
import { paymeReceiptFor, receiptLinkFor } from "./fiscal";
import { createCheckout } from "./payments";
import { refundUnfulfilledOrder } from "./returns";
import { isNotEnough, moveStock } from "./stock";
import type { TenantContext } from "./tenant";

type Tx = Prisma.TransactionClient;

const asStore = (storeId: string, customerId?: string) => ({ userId: null, storeIds: [storeId], isMallStaff: false, customerId: customerId ?? null });
const asCustomer = (c: SiteCustomer) => ({ userId: null, storeIds: [], isMallStaff: false, customerId: c.id });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NUMBER = /^[0-9A-Z]{4}-[0-9A-Z]{4}$/;
/** Online payments need at least this much (Payme/Click minimum). */
const MIN_ONLINE_UZS = 1000;
/** The database refuses larger orders (orders_total_check) and order lines are 32-bit integers. */
const MAX_ORDER_UZS = 100_000_000;
const MAX_LINE_UZS = 2_147_483_647;

export type OrderResult = { ok: true; number: string; url?: string } | { ok: false; errors: FieldErrors };
const fail = (errors: FieldErrors): OrderResult => ({ ok: false, errors });

// ------------------------------------------------------------------ the cart

export type QuoteLine = {
  variantId: string;
  productId: string;
  title: LocalizedText;
  variantLabel: string;
  unitPriceUzs: number;
  qty: number;
  lineUzs: number;
  state: "in" | "low" | "out";
  tracked: boolean;
  /** Receipt fields copied to the order line (Stage 11). */
  mxik: string | null;
  packageCode: string | null;
  vatPercent: number | null;
};

export type Quote = {
  storeId: string;
  storeSlug: string;
  storeName: LocalizedText;
  lines: QuoteLine[];
  subtotalUzs: number;
  discountUzs: number;
  totalUzs: number;
  promo: { code: string; ok: boolean; error?: string; promoCodeId?: string } | null;
  canPickup: boolean;
  canDelivery: boolean;
  providers: Provider[];
  /** Every line has MXIK, package code and VAT: online payment is possible (Stage 11, F30). */
  fiscalOk: boolean;
};

export type QuoteError = "empty" | "oneStore" | "unavailable" | "tooLarge";

/** The cart priced by the server: one store, live products only, current prices. */
export async function quoteCart(rawLines: unknown, rawPromo?: unknown, now = new Date()): Promise<{ ok: true; quote: Quote } | { ok: false; error: QuoteError }> {
  const lines = parseCart(rawLines);
  if (!lines) return { ok: false, error: "empty" };
  const variants = await withPublicDb((tx) =>
    tx.productVariant.findMany({
      where: { id: { in: lines.map((l) => l.variantId) }, archived: false, product: { status: "published", store: { status: "published" } } },
      select: {
        id: true,
        size: true,
        color: true,
        isDefault: true,
        sku: true,
        priceUzs: true,
        storeId: true,
        product: { select: { id: true, name: true, priceUzs: true, salePriceUzs: true, trackStock: true, inStock: true, mxik: true, packageCode: true, vatPercent: true } },
        store: { select: { slug: true, name: true } },
      },
    }),
  );
  if (variants.length !== lines.length) return { ok: false, error: "unavailable" };
  const storeIds = new Set(variants.map((v) => v.storeId));
  if (storeIds.size !== 1) return { ok: false, error: "oneStore" };
  const storeId = variants[0]!.storeId;

  const { states, perms, providers, promo } = await withDbContext(asStore(storeId), async (tx) => {
    const avail = await tx.$queryRaw<{ variant_id: string; state: "in" | "low" | "out" }[]>`SELECT variant_id, state FROM store_variant_availability(${storeId}::uuid)`;
    const perms = await tx.storePermission.findUnique({ where: { storeId }, select: { pickupEnabled: true, deliveryEnabled: true, paymentsEnabled: true, canPromoCode: true } });
    const keys = await tx.paymentCredential.findMany({ where: { storeId, status: "active" }, select: { provider: true } });
    // The same normalisation as the till (" qish 20 " -> "QISH20").
    const code = normalizeCode(rawPromo).slice(0, 20) || null;
    const promo = code ? await tx.promoCode.findFirst({ where: { code, OR: [{ storeId }, { storeId: null }] } }) : null;
    return { states: new Map(avail.map((a) => [a.variant_id, a.state])), perms, providers: keys.map((k) => k.provider), promo: { code, row: promo } };
  });

  const byId = new Map(variants.map((v) => [v.id, v]));
  const quoteLines: QuoteLine[] = lines.map((l: CartLine) => {
    const v = byId.get(l.variantId)!;
    const price = unitPrice(v.product, v);
    return {
      variantId: v.id,
      productId: v.product.id,
      title: v.product.name as LocalizedText,
      variantLabel: variantLabel(v),
      unitPriceUzs: price,
      qty: l.qty,
      lineUzs: price * l.qty,
      state: states.get(v.id) ?? "out",
      tracked: v.product.trackStock,
      mxik: v.product.mxik,
      packageCode: v.product.packageCode,
      vatPercent: v.product.vatPercent,
    };
  });
  const subtotal = quoteLines.reduce((s, l) => s + l.lineUzs, 0);
  // Refuse here what the database would refuse at checkout with an error page.
  if (subtotal > MAX_ORDER_UZS || quoteLines.some((l) => l.lineUzs > MAX_LINE_UZS)) return { ok: false, error: "tooLarge" };

  let promoView: Quote["promo"] = null;
  let discount = 0;
  if (promo.code) {
    const c = promo.row;
    if (!c) promoView = { code: promo.code, ok: false, error: "promoUnknown" };
    // The mall's switch for this store (F29); no permissions row = off, as store_can_promo_code() says.
    else if (!perms?.canPromoCode) promoView = { code: promo.code, ok: false, error: "promoOff" };
    else if (!c.active || now < c.startsAt || now >= c.endsAt) promoView = { code: promo.code, ok: false, error: "promoNotNow" };
    else if (c.maxUses !== null && c.uses >= c.maxUses) promoView = { code: promo.code, ok: false, error: "promoUsedUp" };
    else {
      // Never the whole price: an online payment needs at least 1 000 so'm.
      discount = Math.min(discountFor(c.kind, c.value, subtotal), Math.max(0, subtotal - MIN_ONLINE_UZS));
      promoView = { code: promo.code, ok: true, promoCodeId: c.id };
    }
  }
  const effective: StorePerms | null = perms as StorePerms | null;
  const onlineOk = !!perms?.paymentsEnabled;
  return {
    ok: true,
    quote: {
      storeId,
      storeSlug: variants[0]!.store.slug,
      storeName: variants[0]!.store.name as LocalizedText,
      lines: quoteLines,
      subtotalUzs: subtotal,
      discountUzs: discount,
      totalUzs: subtotal - discount,
      promo: promoView,
      // No permissions row yet = the schema defaults: pickup on, delivery off.
      canPickup: effective ? effective.pickupEnabled : true,
      canDelivery: effective ? effective.deliveryEnabled : false,
      providers: onlineOk ? PROVIDERS.filter((p) => providers.includes(p)) : [],
      fiscalOk: quoteLines.every(fiscalReady),
    },
  };
}

/** For the public store page: can it take orders, and each product's variants with live availability. */
export async function storeOrderInfo(storeId: string): Promise<{ canOrder: boolean; variants: Map<string, PublicVariant[]> }> {
  return withDbContext(asStore(storeId), async (tx) => {
    const perms = await tx.storePermission.findUnique({ where: { storeId }, select: { pickupEnabled: true, deliveryEnabled: true } });
    const canOrder = perms ? perms.pickupEnabled || perms.deliveryEnabled : true;
    const variants = new Map<string, PublicVariant[]>();
    if (!canOrder) return { canOrder, variants };
    const rows = await tx.$queryRaw<{ product_id: string; variant_id: string; is_default: boolean; size: string | null; color: string | null; price_uzs: number | null; state: "in" | "low" | "out" }[]>`SELECT * FROM store_variant_availability(${storeId}::uuid)`;
    const products = await tx.product.findMany({ where: { storeId, status: "published" }, select: { id: true, priceUzs: true, salePriceUzs: true } });
    const byId = new Map(products.map((p) => [p.id, p]));
    for (const r of rows) {
      const p = byId.get(r.product_id);
      if (!p) continue;
      const v: PublicVariant = { id: r.variant_id, label: variantLabel({ isDefault: r.is_default, size: r.size, color: r.color, sku: null }), priceUzs: unitPrice(p, { priceUzs: r.price_uzs }), state: r.state };
      variants.set(r.product_id, [...(variants.get(r.product_id) ?? []), v]);
    }
    return { canOrder, variants };
  });
}

// ------------------------------------------------------------------ checkout

/** Makes the order, reserves its stock and uses the promo code, all in one transaction. */
export async function placeOrder(c: SiteCustomer, rawLines: unknown, raw: Record<string, unknown>, now = new Date()): Promise<OrderResult> {
  const parsed = parseCheckout(raw);
  if (!parsed.ok) return fail(parsed.errors);
  const input = parsed.value;
  const q = await quoteCart(rawLines, input.promoCode, now);
  if (!q.ok) return fail({ _form: q.error });
  const quote = q.quote;
  if (quote.lines.some((l) => l.state === "out")) return fail({ _form: "outOfStock" });
  if (input.promoCode && !quote.promo?.ok) return fail({ promoCode: quote.promo?.error ?? "promoUnknown" });
  if (input.fulfilment === "pickup" && !quote.canPickup) return fail({ fulfilment: "notOffered" });
  if (input.fulfilment === "delivery" && !quote.canDelivery) return fail({ fulfilment: "notOffered" });
  // ASSUMPTION #91: no cash on delivery; delivery is paid online.
  if (input.fulfilment === "delivery" && input.payMode !== "online") return fail({ payMode: "deliveryOnline" });
  if (input.payMode === "online" && (!input.provider || !quote.providers.includes(input.provider))) return fail({ provider: "notOffered" });
  if (input.payMode === "online" && quote.totalUzs < MIN_ONLINE_UZS) return fail({ _form: "tooSmall" });
  // F30: an online payment needs a fiscal receipt, and a receipt needs MXIK, package code and VAT.
  if (input.payMode === "online" && !quote.fiscalOk) return fail({ payMode: "fiscalMissing" });

  const holdUntil = new Date(now.getTime() + (input.payMode === "online" ? ONLINE_HOLD_MIN * 60_000 : PICKUP_HOLD_HOURS * 3_600_000));
  const open = await withDbContext(asCustomer(c), (tx) => tx.order.count({ where: { customerId: c.id, status: { in: ["pending_payment", "new", "ready"] } } }));
  if (open >= 10) return fail({ _form: "tooManyOpen" });

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const number = await withDbContext(asStore(quote.storeId, c.id), async (tx) => {
        const order = await tx.order.create({
          data: {
            number: orderNumber(randomBytes(8)),
            storeId: quote.storeId,
            customerId: c.id,
            status: input.payMode === "online" ? "pending_payment" : "new",
            fulfilment: input.fulfilment,
            payMode: input.payMode,
            provider: input.provider,
            contactName: input.name,
            contactPhone: input.phone,
            deliveryAddress: input.address,
            note: input.note,
            subtotalUzs: quote.subtotalUzs,
            discountUzs: quote.discountUzs,
            totalUzs: quote.totalUzs,
            promoCodeId: quote.promo?.ok ? quote.promo.promoCodeId! : null,
            reservedUntil: holdUntil,
          },
          select: { id: true, number: true },
        });
        for (const l of quote.lines) {
          await tx.orderItem.create({
            data: {
              orderId: order.id,
              storeId: quote.storeId,
              productId: l.productId,
              variantId: l.variantId,
              title: (l.title.uz || l.title.ru || l.title.cy || "—").slice(0, 200),
              variantLabel: l.variantLabel || null,
              unitPriceUzs: l.unitPriceUzs,
              qty: l.qty,
              lineUzs: l.lineUzs,
              reserved: l.tracked,
              mxik: l.mxik,
              packageCode: l.packageCode,
              vatPercent: l.vatPercent,
            },
          });
          if (l.tracked) await moveStock(tx, { storeId: quote.storeId, variantId: l.variantId, kind: "reserve", qty: l.qty, refType: "order", refId: order.id });
        }
        if (quote.promo?.ok && quote.discountUzs > 0) {
          await tx.promoRedemption.create({ data: { codeId: quote.promo.promoCodeId!, storeId: quote.storeId, channel: "online", orderUzs: quote.subtotalUzs, discountUzs: quote.discountUzs } });
        }
        await tx.auditLog.createMany({
          data: [{ actorId: c.id, actorKind: "customer", action: "order.create", entity: "order", entityId: order.id, storeId: quote.storeId, after: { number: order.number, total: quote.totalUzs, payMode: input.payMode, lines: quote.lines.length } }],
        });
        return order.number;
      });
      return { ok: true, number };
    } catch (e) {
      if (isNotEnough(e)) return fail({ _form: "outOfStock" });
      if (e instanceof Error && e.message.includes("promo_redemptions")) return fail({ promoCode: e.message.includes("may not run promo codes") ? "promoOff" : "promoNotNow" });
      if (e instanceof Error && e.message.includes("promo_codes_uses")) return fail({ promoCode: "promoUsedUp" });
      // A clash of the random number: try again with a new one.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") continue;
      throw e;
    }
  }
  return fail({ _form: "busy" });
}

/** Sends the customer to the provider's page for an unpaid online order (a fresh payment row each time). */
export async function startOrderPayment(c: SiteCustomer, rawNumber: unknown, locale: string, now = new Date()): Promise<OrderResult> {
  if (typeof rawNumber !== "string" || !NUMBER.test(rawNumber)) return fail({ _form: "notFound" });
  const order = await withDbContext(asCustomer(c), (tx) =>
    tx.order.findFirst({ where: { number: rawNumber, customerId: c.id }, select: { id: true, number: true, storeId: true, status: true, provider: true, totalUzs: true, reservedUntil: true } }),
  );
  if (!order) return fail({ _form: "notFound" });
  if (order.status !== "pending_payment" || !order.provider) return fail({ _form: "notPayable" });
  if (order.reservedUntil.getTime() <= now.getTime() + 60_000) return fail({ _form: "expired" });
  const made = await withDbContext(asStore(order.storeId), async (tx) => {
    const key = await tx.paymentCredential.findFirst({ where: { storeId: order.storeId, provider: order.provider!, status: "active" } });
    if (!key) return null;
    // An earlier link that is still open is reused, not doubled.
    const earlier = await tx.payment.findFirst({
      where: { orderId: order.id, status: { in: ["created", "pending"] }, credentialId: key.id, expiresAt: { gt: now }, checkoutUrl: { not: null } },
      select: { id: true, checkoutUrl: true },
    });
    if (earlier) return { key, payment: { id: earlier.id }, url: earlier.checkoutUrl };
    // Payme makes the fiscal receipt from this "detail" (Stage 11).
    const receipt = order.provider === "payme" ? await paymeReceiptFor(tx, order.id) : null;
    const payment = await tx.payment.create({
      data: { storeId: order.storeId, provider: order.provider!, credentialId: key.id, purpose: "order", orderId: order.id, amountUzs: order.totalUzs, expiresAt: order.reservedUntil, ...(receipt ? { receipt } : {}) },
      select: { id: true },
    });
    return { key, payment, url: null as string | null };
  });
  if (!made) return fail({ _form: "providerOff" });
  if (made.url) return { ok: true, number: order.number, url: made.url };
  const returnUrl = `${siteOrigin(process.env.SITE_ORIGIN, process.env.ADMIN_ORIGIN)}/${locale}/orders/${order.number}`;
  const url = await createCheckout(order.storeId, made.key, { id: made.payment.id, amountUzs: order.totalUzs }, returnUrl, locale === "ru" ? "ru" : "uz", `POYTAXT ${order.number}`);
  if (!url) return fail({ _form: "providerDown" });
  return { ok: true, number: order.number, url };
}

// ------------------------------------------------------------------ the customer's view

const orderView = {
  id: true,
  number: true,
  status: true,
  step: true,
  fulfilment: true,
  payMode: true,
  provider: true,
  subtotalUzs: true,
  discountUzs: true,
  totalUzs: true,
  reservedUntil: true,
  paidAt: true,
  readyAt: true,
  pickedUpAt: true,
  cancelledAt: true,
  cancelReason: true,
  createdAt: true,
  contactName: true,
  contactPhone: true,
  deliveryAddress: true,
  note: true,
  store: { select: { slug: true, name: true, unit: true, phone: true } },
  items: { select: { id: true, title: true, variantLabel: true, unitPriceUzs: true, qty: true, lineUzs: true, productId: true, variantId: true }, orderBy: { id: "asc" } },
} satisfies Prisma.OrderSelect;

export type CustomerOrder = Prisma.OrderGetPayload<{ select: typeof orderView }> & { pickupCode: string | null; receiptUrl: string | null };

export async function listCustomerOrders(c: SiteCustomer) {
  return withDbContext(asCustomer(c), (tx) =>
    tx.order.findMany({
      where: { customerId: c.id },
      select: { number: true, status: true, totalUzs: true, createdAt: true, payMode: true, store: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
  );
}

/** One of the customer's own orders; the pickup code only once the order is confirmed. */
export async function getCustomerOrder(c: SiteCustomer, rawNumber: unknown): Promise<CustomerOrder | null> {
  if (typeof rawNumber !== "string" || !NUMBER.test(rawNumber)) return null;
  const found = await withDbContext(asCustomer(c), async (tx) => {
    const o = await tx.order.findFirst({ where: { number: rawNumber, customerId: c.id }, select: orderView });
    return o ? { o, receiptUrl: await receiptLinkFor(tx, o.id) } : null;
  });
  if (!found) return null;
  const { o, receiptUrl } = found;
  const showCode = o.status === "new" || o.status === "ready";
  return { ...o, pickupCode: showCode ? pickupCode(customerSecret("pickup"), o.id) : null, receiptUrl };
}

/** The customer gives up an order that was not paid online. */
export async function cancelByCustomer(c: SiteCustomer, rawNumber: unknown): Promise<OrderResult> {
  if (typeof rawNumber !== "string" || !NUMBER.test(rawNumber)) return fail({ _form: "notFound" });
  const o = await withDbContext(asCustomer(c), (tx) => tx.order.findFirst({ where: { number: rawNumber, customerId: c.id }, select: { id: true, storeId: true, status: true, paidAt: true } }));
  if (!o) return fail({ _form: "notFound" });
  if (o.paidAt || !["pending_payment", "new"].includes(o.status)) return fail({ _form: "notCancellable" });
  const r = await cancelOrder(o.storeId, o.id, "customer", { kind: "customer", id: c.id });
  return r.ok ? { ok: true, number: rawNumber } : r;
}

// ------------------------------------------------------------------ the store's view

export type OrderActor = { userId: string; storeId: string; enabled: boolean };

export function orderActor(t: TenantContext): OrderActor | null {
  return t.store ? { userId: t.session.userId, storeId: t.store.id, enabled: t.perms.pickupEnabled || t.perms.deliveryEnabled } : null;
}

export type StoreOrderFilter = "open" | "done";

export async function listStoreOrders(a: OrderActor, filter: StoreOrderFilter = "open") {
  const statuses: OrderStatus[] = filter === "open" ? ["new", "ready", "pending_payment"] : ["picked_up", "cancelled"];
  return withDbContext(asStore(a.storeId), (tx) =>
    tx.order.findMany({
      where: { storeId: a.storeId, status: { in: statuses } },
      select: { ...orderView, id: true },
      orderBy: filter === "open" ? { createdAt: "asc" } : { updatedAt: "desc" },
      take: 200,
    }),
  );
}

/** For the cabinet's sound alert: how many paid-or-confirmed orders wait, and the newest time. */
export async function storeOrderPulse(a: OrderActor): Promise<{ waiting: number; newest: string | null }> {
  const rows = await withDbContext(asStore(a.storeId), (tx) =>
    tx.order.findMany({ where: { storeId: a.storeId, status: "new" }, select: { createdAt: true, paidAt: true }, orderBy: { createdAt: "desc" }, take: 50 }),
  );
  const newest = rows.reduce<Date | null>((m, r) => {
    const t = r.paidAt ?? r.createdAt;
    return !m || t > m ? t : m;
  }, null);
  return { waiting: rows.length, newest: newest?.toISOString() ?? null };
}

async function audit(tx: Tx, a: OrderActor, action: string, orderId: string, after: unknown) {
  await tx.auditLog.createMany({ data: [{ actorId: a.userId, actorKind: "staff", action, entity: "order", entityId: orderId, storeId: a.storeId, after: JSON.parse(JSON.stringify(after)) }] });
}

/** The extra steps this store's orders go through (superadmin's choice, F23). */
export async function storeOrderSteps(a: OrderActor): Promise<string[]> {
  const p = await withDbContext(asStore(a.storeId), (tx) => tx.storePermission.findUnique({ where: { storeId: a.storeId }, select: { orderSteps: true } }));
  return p?.orderSteps ?? [];
}

/** Moves an order to its next extra step; the customer sees it. Status, money and stock stay. */
export async function advanceStep(a: OrderActor, id: unknown): Promise<OrderResult> {
  if (!a.enabled) return fail({ _form: "forbidden" });
  if (typeof id !== "string" || !UUID.test(id)) return fail({ _form: "notFound" });
  const steps = await storeOrderSteps(a);
  return withDbContext(asStore(a.storeId), async (tx) => {
    const o = await tx.order.findFirst({ where: { id, storeId: a.storeId }, select: { id: true, number: true, status: true, step: true, fulfilment: true } });
    if (!o) return fail({ _form: "notFound" });
    const step = nextStep(o, steps);
    if (!step) return fail({ _form: "wrongStatus" });
    // Only from the step we saw: two clicks move it once.
    const moved = await tx.order.updateMany({ where: { id, status: o.status, step: o.step }, data: { step } });
    if (moved.count === 0) return fail({ _form: "wrongStatus" });
    await audit(tx, a, "order.step", id, { number: o.number, step });
    return { ok: true, number: o.number } as OrderResult;
  });
}

/** new -> ready: the goods are packed and wait at the counter. */
export async function markReady(a: OrderActor, id: unknown): Promise<OrderResult> {
  if (!a.enabled) return fail({ _form: "forbidden" });
  if (typeof id !== "string" || !UUID.test(id)) return fail({ _form: "notFound" });
  return withDbContext(asStore(a.storeId), async (tx) => {
    const o = await tx.order.findFirst({ where: { id, storeId: a.storeId }, select: { id: true, number: true, status: true } });
    if (!o) return fail({ _form: "notFound" });
    if (o.status !== "new") return fail({ _form: "wrongStatus" });
    await tx.order.update({ where: { id }, data: { status: "ready", readyAt: new Date() } });
    await audit(tx, a, "order.ready", id, { number: o.number });
    return { ok: true, number: o.number } as OrderResult;
  });
}


function sameCode(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * ready -> picked_up with the customer's 6-digit code: the reserved stock leaves
 * the shelf and the sale goes into the one sales ledger. `method` is how a
 * pay-at-pickup order was paid at the counter.
 */
class HandOverStockError extends Error {}

export async function handOver(a: OrderActor, id: unknown, rawCode: unknown, rawMethod: unknown): Promise<OrderResult> {
  try {
    return await handOverTx(a, id, rawCode, rawMethod);
  } catch (e) {
    if (e instanceof HandOverStockError) return fail({ _form: "stockMismatch" });
    throw e;
  }
}

async function handOverTx(a: OrderActor, id: unknown, rawCode: unknown, rawMethod: unknown): Promise<OrderResult> {
  if (!a.enabled) return fail({ _form: "forbidden" });
  if (typeof id !== "string" || !UUID.test(id)) return fail({ _form: "notFound" });
  const code = typeof rawCode === "string" ? rawCode.replace(/\D/g, "") : "";
  return withDbContext(asStore(a.storeId), async (tx) => {
    const o = await tx.order.findFirst({
      where: { id, storeId: a.storeId },
      select: { id: true, number: true, status: true, payMode: true, provider: true, customerId: true, subtotalUzs: true, discountUzs: true, totalUzs: true, promoCodeId: true, items: true },
    });
    if (!o) return fail({ _form: "notFound" });
    if (o.status !== "ready") return fail({ _form: "wrongStatus" });
    if (!sameCode(code, pickupCode(customerSecret("pickup"), o.id))) return fail({ code: "badCode" });
    const method = o.payMode === "online" ? o.provider! : HANDOVER_METHODS.find((m) => m === rawMethod);
    if (!method) return fail({ method: "required" });
    // Lock the order: two clicks cannot hand it over twice.
    const moved = await tx.order.updateMany({ where: { id, status: "ready" }, data: { status: "picked_up", pickedUpAt: new Date() } });
    if (moved.count === 0) return fail({ _form: "wrongStatus" });
    // Lines that were not tracked at checkout reserved nothing. If the store has
    // started counting that product since (its first delivery switches tracking
    // on), the pieces still leave the shelf now, as a sale.
    const unreserved = o.items.filter((l) => !l.reserved).map((l) => l.productId);
    const nowTracked = new Set(
      unreserved.length ? (await tx.product.findMany({ where: { id: { in: unreserved }, storeId: a.storeId, trackStock: true }, select: { id: true } })).map((p) => p.id) : [],
    );
    try {
      for (const line of o.items) {
        if (line.reserved) {
          await moveStock(tx, { storeId: a.storeId, variantId: line.variantId, kind: "fulfil", qty: line.qty, refType: "order", refId: o.id, actorId: a.userId });
          await tx.orderItem.update({ where: { id: line.id }, data: { reserved: false } });
        } else if (nowTracked.has(line.productId)) {
          await moveStock(tx, { storeId: a.storeId, variantId: line.variantId, kind: "sale", qty: -line.qty, refType: "order", refId: o.id, actorId: a.userId });
        }
      }
    } catch (e) {
      // The counted stock says these pieces are not there: the store fixes the count first.
      if (isNotEnough(e)) throw new HandOverStockError();
      throw e;
    }
    const sale = await tx.sale.create({
      data: {
        storeId: a.storeId,
        channel: "online",
        orderId: o.id,
        customerId: o.customerId,
        sellerId: a.userId,
        paymentMethod: method,
        subtotalUzs: o.subtotalUzs,
        discountUzs: o.discountUzs,
        totalUzs: o.totalUzs,
        promoCodeId: o.promoCodeId,
      },
      select: { id: true },
    });
    await tx.saleItem.createMany({
      data: o.items.map((l) => ({ saleId: sale.id, storeId: a.storeId, productId: l.productId, variantId: l.variantId, title: l.title, variantLabel: l.variantLabel, unitPriceUzs: l.unitPriceUzs, qty: l.qty, lineUzs: l.lineUzs })),
    });
    await audit(tx, a, "order.handover", o.id, { number: o.number, sale: sale.id, method });
    return { ok: true, number: o.number } as OrderResult;
  });
}

/** The store cancels an order; a Click-paid one is refunded through Click first (Payme: in its cabinet). */
export async function cancelByStore(a: OrderActor, id: unknown, rawReason: unknown): Promise<OrderResult> {
  if (!a.enabled) return fail({ _form: "forbidden" });
  if (typeof id !== "string" || !UUID.test(id)) return fail({ _form: "notFound" });
  const reason = typeof rawReason === "string" ? rawReason.trim().slice(0, 300) : "";
  if (reason.length < 3) return fail({ reason: "reasonRequired" });
  const o = await withDbContext(asStore(a.storeId), (tx) => tx.order.findFirst({ where: { id, storeId: a.storeId }, select: { id: true, paidAt: true, status: true } }));
  if (!o) return fail({ _form: "notFound" });
  if (o.paidAt) {
    // Paid online and not handed over: the money goes back first (Click), then the order closes.
    const r = await refundUnfulfilledOrder(a, o.id, reason);
    return r.ok ? { ok: true, number: "" } : r;
  }
  return cancelOrder(a.storeId, o.id, reason, { kind: "staff", id: a.userId });
}

/** Cancels an open order: frees its stock and closes its unpaid payment links. */
async function cancelOrder(storeId: string, orderId: string, reason: string, by: { kind: "staff" | "customer" | "system"; id: string | null }): Promise<OrderResult> {
  return withDbContext(asStore(storeId), async (tx) => {
    const o = await tx.order.findFirst({ where: { id: orderId, storeId }, select: { id: true, storeId: true, number: true, status: true, paidAt: true } });
    if (!o) return fail({ _form: "notFound" });
    if (o.paidAt || !["pending_payment", "new", "ready"].includes(o.status)) return fail({ _form: "notCancellable" });
    // A payment the provider is processing right now must finish or time out first.
    const live = await tx.paymentTransaction.count({ where: { storeId, state: 1, payment: { orderId: o.id } } });
    if (live > 0) return fail({ _form: "paymentInProgress" });
    const moved = await tx.order.updateMany({ where: { id: o.id, status: o.status, paidAt: null }, data: { status: "cancelled", cancelledAt: new Date(), cancelReason: reason } });
    if (moved.count === 0) return fail({ _form: "notCancellable" });
    await releaseOrderStock(tx, o);
    await tx.payment.updateMany({ where: { orderId: o.id, status: "created" }, data: { status: "cancelled" } });
    await tx.auditLog.createMany({ data: [{ actorId: by.id, actorKind: by.kind, action: "order.cancel", entity: "order", entityId: o.id, storeId, after: { number: o.number, reason } }] });
    return { ok: true, number: o.number } as OrderResult;
  });
}

/**
 * Part of `npm run payments:reconcile`: unpaid online orders past their hold time
 * and pay-at-pickup orders nobody collected within 72 hours are cancelled.
 * `storeIds` limits the run to some stores (tests); the timer runs it for all.
 */
export async function expireOrders(now = new Date(), storeIds?: string[]): Promise<number> {
  const stale = await withDbContext({ userId: null, storeIds: [], isMallStaff: true }, (tx) =>
    tx.order.findMany({
      where: {
        ...(storeIds ? { storeId: { in: storeIds } } : {}),
        // An order whose payment the provider is processing right now waits (cancelOrder refuses it).
        payments: { none: { transactions: { some: { state: 1 } } } },
        OR: [
          { status: "pending_payment", reservedUntil: { lt: now } },
          { payMode: "on_pickup", status: { in: ["new", "ready"] }, reservedUntil: { lt: now } },
        ],
      },
      select: { id: true, storeId: true },
      // Oldest first, so a few stuck orders never hide the rest from the 500.
      orderBy: { reservedUntil: "asc" },
      take: 500,
    }),
  );
  let n = 0;
  for (const o of stale) {
    const r = await cancelOrder(o.storeId, o.id, "expired", { kind: "system", id: null });
    if (r.ok) n++;
  }
  return n;
}
