import "server-only";
// Reports (Stage 14; PRD F26, F33):
//   * the store's sales journal (online and till) with CSV export;
//   * the store's own customer base (store_customers(), F33), export only when
//     the mall allows it (canExportCustomers), every export audited;
//   * the mall overview of all stores: sales, payment methods, returns, rating.
// Relations are read one query after another inside a transaction (pg refuses
// parallel queries on one connection).
import type { Prisma } from "@/generated/prisma/client";
import { canAnalytics, type Access } from "@/lib/permissions";
import type { Channel, Period } from "@/lib/reports";
import { withDbContext } from "./db";
import type { TenantContext } from "./tenant";

type Tx = Prisma.TransactionClient;
export type ReportActor = { userId: string; storeId: string; storeName: string; enabled: boolean; canExport: boolean };

export function reportActor(t: TenantContext): ReportActor | null {
  if (!t.store) return null;
  const name = t.store.name as Record<string, string> | string;
  return {
    userId: t.session.userId,
    storeId: t.store.id,
    storeName: typeof name === "string" ? name : (name.uz ?? Object.values(name)[0] ?? ""),
    enabled: t.perms.canViewSales,
    canExport: t.perms.canExportCustomers,
  };
}

const asStore = (a: ReportActor) => ({ userId: a.userId, storeIds: [a.storeId], isMallStaff: false });

async function audit(tx: Tx, a: { userId: string; storeId: string | null }, action: string, after: object) {
  await tx.auditLog.createMany({ data: [{ actorId: a.userId, actorKind: "staff", action, entity: "report", entityId: a.storeId ?? "mall", storeId: a.storeId, after: JSON.parse(JSON.stringify(after)) }] });
}

// ------------------------------------------------------------------ sales journal (F26)

export const JOURNAL_LIMIT = 5000;

export type JournalRow = {
  id: string;
  seq: string;
  createdAt: Date;
  channel: string;
  orderNumber: string | null;
  items: { title: string; variantLabel: string | null; qty: number; lineUzs: number }[];
  pieces: number;
  subtotalUzs: number;
  discountUzs: number;
  totalUzs: number;
  paymentMethod: string;
  promoCode: string | null;
  staffName: string | null;
  refundedUzs: number;
};

export type JournalTotals = { count: number; totalUzs: number; discountUzs: number; refundedUzs: number; byMethod: Record<string, number>; byChannel: Record<string, number> };

async function readJournal(tx: Tx, storeId: string, p: Period, channel: Channel | null, limit: number): Promise<JournalRow[]> {
  const sales = await tx.sale.findMany({
    where: { storeId, createdAt: { gte: p.fromAt, lt: p.toAt }, ...(channel ? { channel } : {}) },
    select: { id: true, seq: true, createdAt: true, channel: true, orderId: true, subtotalUzs: true, discountUzs: true, totalUzs: true, paymentMethod: true, promoCodeId: true, staffId: true },
    orderBy: { createdAt: "desc" },
    take: limit,
  });
  const ids = sales.map((s) => s.id);
  const items = await tx.saleItem.findMany({ where: { saleId: { in: ids } }, select: { saleId: true, title: true, variantLabel: true, qty: true, lineUzs: true }, orderBy: { id: "asc" } });
  const orders = await tx.order.findMany({ where: { id: { in: sales.flatMap((s) => (s.orderId ? [s.orderId] : [])) } }, select: { id: true, number: true } });
  const promos = await tx.promoCode.findMany({ where: { id: { in: sales.flatMap((s) => (s.promoCodeId ? [s.promoCodeId] : [])) } }, select: { id: true, code: true } });
  const staff = await tx.storeStaff.findMany({ where: { id: { in: sales.flatMap((s) => (s.staffId ? [s.staffId] : [])) } }, select: { id: true, name: true } });
  const refunds = await tx.return.groupBy({ by: ["saleId"], where: { saleId: { in: ids }, status: "refunded" }, _sum: { refundUzs: true } });
  return sales.map((s) => {
    const lines = items.filter((i) => i.saleId === s.id).map(({ saleId: _, ...i }) => i);
    return {
      id: s.id,
      seq: s.seq.toString(),
      createdAt: s.createdAt,
      channel: s.channel,
      orderNumber: orders.find((o) => o.id === s.orderId)?.number ?? null,
      items: lines,
      pieces: lines.reduce((n, i) => n + i.qty, 0),
      subtotalUzs: s.subtotalUzs,
      discountUzs: s.discountUzs,
      totalUzs: s.totalUzs,
      paymentMethod: s.paymentMethod,
      promoCode: promos.find((x) => x.id === s.promoCodeId)?.code ?? null,
      staffName: staff.find((x) => x.id === s.staffId)?.name ?? null,
      refundedUzs: refunds.find((r) => r.saleId === s.id)?._sum.refundUzs ?? 0,
    };
  });
}

function totalsOf(rows: JournalRow[]): JournalTotals {
  const t: JournalTotals = { count: rows.length, totalUzs: 0, discountUzs: 0, refundedUzs: 0, byMethod: {}, byChannel: {} };
  for (const r of rows) {
    t.totalUzs += r.totalUzs;
    t.discountUzs += r.discountUzs;
    t.refundedUzs += r.refundedUzs;
    t.byMethod[r.paymentMethod] = (t.byMethod[r.paymentMethod] ?? 0) + r.totalUzs;
    t.byChannel[r.channel] = (t.byChannel[r.channel] ?? 0) + r.totalUzs;
  }
  return t;
}

/** The page: the newest 300 rows and totals over the whole period (up to the export cap). */
export async function salesJournal(a: ReportActor, p: Period, channel: Channel | null) {
  if (!a.enabled) return null;
  return withDbContext(asStore(a), async (tx) => {
    const rows = await readJournal(tx, a.storeId, p, channel, JOURNAL_LIMIT);
    return { rows: rows.slice(0, 300), totals: totalsOf(rows), capped: rows.length >= JOURNAL_LIMIT };
  });
}

/** The CSV rows (header first), and an audit line saying who took the file. */
export async function salesJournalExport(a: ReportActor, p: Period, channel: Channel | null) {
  if (!a.enabled) return null;
  return withDbContext(asStore(a), async (tx) => {
    const rows = await readJournal(tx, a.storeId, p, channel, JOURNAL_LIMIT);
    await audit(tx, a, "sales.export", { from: p.from, to: p.to, channel, rows: rows.length });
    return rows;
  });
}

// ------------------------------------------------------------------ customer base (F33)

export type StoreCustomer = { id: string; name: string | null; phone: string; orders: number; purchases: number; totalUzs: number; lastAt: Date | null; returns: number; refundedUzs: number; reviews: number; avgRating: number | null };

type RawCustomer = { id: string; name: string | null; phone: string; orders: number; purchases: number; total_uzs: bigint; last_at: Date | null; returns: number; refunded_uzs: bigint; reviews: number; avg_rating: Prisma.Decimal | null };

async function readCustomers(tx: Tx, storeId: string): Promise<StoreCustomer[]> {
  const rows = await tx.$queryRaw<RawCustomer[]>`SELECT * FROM store_customers(${storeId}::uuid) ORDER BY last_at DESC NULLS LAST LIMIT 20000`;
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    phone: r.phone,
    orders: r.orders,
    purchases: r.purchases,
    totalUzs: Number(r.total_uzs),
    lastAt: r.last_at,
    returns: r.returns,
    refundedUzs: Number(r.refunded_uzs),
    reviews: r.reviews,
    avgRating: r.avg_rating === null ? null : Number(r.avg_rating),
  }));
}

export async function storeCustomers(a: ReportActor): Promise<StoreCustomer[] | null> {
  if (!a.enabled) return null;
  return withDbContext(asStore(a), (tx) => readCustomers(tx, a.storeId));
}

/** Only when the mall allows it (F29 canExportCustomers); the count goes to the audit log. */
export async function storeCustomersExport(a: ReportActor): Promise<StoreCustomer[] | null> {
  if (!a.enabled || !a.canExport) return null;
  return withDbContext(asStore(a), async (tx) => {
    const rows = await readCustomers(tx, a.storeId);
    await audit(tx, a, "customers.export", { rows: rows.length });
    return rows;
  });
}

// ------------------------------------------------------------------ mall overview (F26)

export type StoreOverview = { storeId: string; name: unknown; count: number; totalUzs: number; onlineUzs: number; tillUzs: number; refundedUzs: number; rating: number | null; reviews: number };
export type MallOverview = { stores: StoreOverview[]; byMethod: Record<string, number>; totalUzs: number; refundedUzs: number; count: number };

export async function mallOverview(access: Access, userId: string, p: Period): Promise<MallOverview | null> {
  if (!canAnalytics(access)) return null;
  return withDbContext({ userId, storeIds: [], isMallStaff: true }, async (tx) => {
    const where = { createdAt: { gte: p.fromAt, lt: p.toAt } };
    const byStore = await tx.sale.groupBy({ by: ["storeId", "channel"], where, _sum: { totalUzs: true }, _count: { _all: true } });
    const byMethod = await tx.sale.groupBy({ by: ["paymentMethod"], where, _sum: { totalUzs: true } });
    const refunds = await tx.return.groupBy({ by: ["storeId"], where: { status: "refunded", refundedAt: { gte: p.fromAt, lt: p.toAt } }, _sum: { refundUzs: true } });
    const ratings = await tx.review.groupBy({ by: ["storeId"], where: { status: "published" }, _avg: { rating: true }, _count: { _all: true } });
    const ids = [...new Set([...byStore.map((s) => s.storeId), ...refunds.map((r) => r.storeId)])];
    const stores = await tx.store.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
    const out: StoreOverview[] = ids.map((id) => {
      const rows = byStore.filter((s) => s.storeId === id);
      const sum = (ch: string) => rows.filter((r) => r.channel === ch).reduce((n, r) => n + (r._sum.totalUzs ?? 0), 0);
      const r = ratings.find((x) => x.storeId === id);
      return {
        storeId: id,
        name: stores.find((s) => s.id === id)?.name ?? null,
        count: rows.reduce((n, x) => n + x._count._all, 0),
        totalUzs: sum("online") + sum("till"),
        onlineUzs: sum("online"),
        tillUzs: sum("till"),
        refundedUzs: refunds.find((x) => x.storeId === id)?._sum.refundUzs ?? 0,
        rating: r?._avg.rating ? Math.round(r._avg.rating * 10) / 10 : null,
        reviews: r?._count._all ?? 0,
      };
    });
    out.sort((x, y) => y.totalUzs - x.totalUzs);
    return {
      stores: out,
      byMethod: Object.fromEntries(byMethod.map((m) => [m.paymentMethod, m._sum.totalUzs ?? 0])),
      totalUzs: out.reduce((n, s) => n + s.totalUzs, 0),
      refundedUzs: out.reduce((n, s) => n + s.refundedUzs, 0),
      count: out.reduce((n, s) => n + s.count, 0),
    };
  });
}
