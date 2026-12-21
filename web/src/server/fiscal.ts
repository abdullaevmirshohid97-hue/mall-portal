import "server-only";
// Fiscal receipts (Stage 11; F21, F30). One row in fiscal_receipts per paid
// order payment, written in the webhook's transaction:
//   * Payme: status "provider" — Payme made the receipt from our "detail";
//   * Click: "queued" — this worker sends the lines (ofd_data/submit_items),
//     retrying with growing waits, then asks for the receipt link;
//   * ATMOS: "manual" until its receipt format is confirmed (#92) — the store
//     prints the receipt in its own cash register; the mall sees the list.
// Anything not issued after a while shows up for the mall and the store.
import type { Prisma } from "@/generated/prisma/client";
import { FISCAL_MAX_ATTEMPTS, clickAuthHeader, clickSubmitBody, paidTiyin, paymeDetail, receiptItems, retryDelayMs, type ReceiptItem } from "@/lib/fiscal";
import type { Provider } from "@/lib/payments";
import { withDbContext } from "./db";
import { decryptKey } from "./payments";

type Tx = Prisma.TransactionClient;
const asStore = (storeId: string) => ({ userId: null, storeIds: [storeId], isMallStaff: false });
const system = { userId: null, storeIds: [], isMallStaff: true };
const CLICK_API = () => (process.env.CLICK_MERCHANT_API_URL?.trim() || "https://api.click.uz/v2/merchant").replace(/\/$/, "");

/** Receipt lines of an order from its stored lines (copies made at checkout). */
export async function orderReceiptItems(tx: Tx, orderId: string): Promise<ReceiptItem[] | null> {
  const o = await tx.order.findUnique({
    where: { id: orderId },
    select: { discountUzs: true, items: { select: { title: true, variantLabel: true, unitPriceUzs: true, qty: true, mxik: true, packageCode: true, vatPercent: true }, orderBy: { id: "asc" } } },
  });
  if (!o) return null;
  return receiptItems(
    o.items.map((i) => ({ ...i, title: i.variantLabel ? `${i.title} (${i.variantLabel})` : i.title })),
    o.discountUzs,
  );
}

/** The Payme "detail" for an order payment, stored on the payment row. */
export async function paymeReceiptFor(tx: Tx, orderId: string) {
  const items = await orderReceiptItems(tx, orderId);
  return items ? paymeDetail(items) : null;
}

/** Called in the webhook transaction right after an order payment is marked paid. */
export async function queueReceipt(tx: Tx, p: { id: string; storeId: string; orderId: string; provider: Provider; amountUzs: number }) {
  const items = await orderReceiptItems(tx, p.orderId);
  // Checkout refuses online payment without the fields, so this is a safety net: the mall sees it as "manual".
  const lines = items ?? [];
  const status = !items ? "manual" : p.provider === "payme" ? "provider" : p.provider === "click" ? "queued" : "manual";
  await tx.fiscalReceipt.createMany({
    data: [{ storeId: p.storeId, paymentId: p.id, orderId: p.orderId, provider: p.provider, status, items: JSON.parse(JSON.stringify(lines)), totalTiyin: BigInt(items ? paidTiyin(items) : p.amountUzs * 100), lastError: items ? null : "fiscal fields missing" }],
    skipDuplicates: true,
  });
}

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

/** One Click receipt: send the lines (once), then ask for the link. */
async function sendClick(row: { id: string; storeId: string; paymentId: string; status: string; items: unknown }, fetcher: Fetcher): Promise<{ status: "sent" | "issued"; url?: string } | { error: string }> {
  const key = await withDbContext(asStore(row.storeId), async (tx) => {
    const pay = await tx.payment.findUnique({ where: { id: row.paymentId }, select: { credential: true, transactions: { where: { state: 2 }, select: { providerTxnId: true }, take: 1 } } });
    return pay ? { cred: pay.credential, clickPaymentId: pay.transactions[0]?.providerTxnId ?? null } : null;
  });
  if (!key?.clickPaymentId) return { error: "no performed Click transaction" };
  const cfg = key.cred.publicConfig as { serviceId?: string; merchantUserId?: string };
  if (!cfg.serviceId || !cfg.merchantUserId) return { error: "Click key has no service/merchant user id" };
  const auth = () => clickAuthHeader(cfg.merchantUserId!, decryptKey(key.cred), Date.now() / 1000);
  const headers = () => ({ Accept: "application/json", "Content-Type": "application/json", Auth: auth() });

  if (row.status === "queued") {
    const body = clickSubmitBody(cfg.serviceId, key.clickPaymentId, row.items as ReceiptItem[]);
    const res = await fetcher(`${CLICK_API()}/payment/ofd_data/submit_items`, { method: "POST", headers: headers(), body: JSON.stringify(body), signal: AbortSignal.timeout(15_000), redirect: "error" });
    const j = (await res.json().catch(() => null)) as { error_code?: number; error_note?: string } | null;
    if (!res.ok || !j || j.error_code !== 0) return { error: `submit_items: HTTP ${res.status} ${j?.error_code ?? ""} ${String(j?.error_note ?? "").slice(0, 200)}`.trim() };
  }
  const res = await fetcher(`${CLICK_API()}/payment/ofd_data/${encodeURIComponent(cfg.serviceId)}/${encodeURIComponent(key.clickPaymentId)}`, { method: "GET", headers: headers(), signal: AbortSignal.timeout(15_000), redirect: "error" });
  const j = (await res.json().catch(() => null)) as { qrCodeURL?: string } | null;
  const url = typeof j?.qrCodeURL === "string" && /^https:\/\/\S{1,500}$/.test(j.qrCodeURL) ? j.qrCodeURL : null;
  return url ? { status: "issued", url } : { status: "sent" };
}

/**
 * The worker (part of `npm run payments:reconcile`): sends due Click receipts.
 * A failure waits 1, 2, 4 ... minutes; after FISCAL_MAX_ATTEMPTS it is "failed"
 * and stays on the mall's list. Safe to run twice: each row is claimed first.
 */
export async function runFiscal(now = new Date(), fetcher: Fetcher = fetch): Promise<{ sent: number; issued: number; failed: number }> {
  const due = await withDbContext(system, (tx) =>
    tx.fiscalReceipt.findMany({ where: { status: { in: ["queued", "sent"] }, provider: "click", nextAttemptAt: { lte: now } }, select: { id: true, storeId: true, paymentId: true, status: true, items: true, attempts: true }, orderBy: { nextAttemptAt: "asc" }, take: 100 }),
  );
  const out = { sent: 0, issued: 0, failed: 0 };
  for (const row of due) {
    // Claim: push next_attempt_at forward so a second worker skips this row.
    const claimed = await withDbContext(asStore(row.storeId), (tx) =>
      tx.fiscalReceipt.updateMany({ where: { id: row.id, status: row.status, attempts: row.attempts }, data: { attempts: row.attempts + 1, nextAttemptAt: new Date(now.getTime() + retryDelayMs(row.attempts + 1)) } }),
    );
    if (claimed.count === 0) continue;
    let r: Awaited<ReturnType<typeof sendClick>>;
    try {
      r = await sendClick(row, fetcher);
    } catch (e) {
      r = { error: e instanceof Error ? e.message.slice(0, 300) : "error" };
    }
    await withDbContext(asStore(row.storeId), async (tx) => {
      if ("error" in r) {
        const giveUp = row.attempts + 1 >= FISCAL_MAX_ATTEMPTS;
        await tx.fiscalReceipt.update({ where: { id: row.id }, data: { lastError: r.error, ...(giveUp ? { status: "failed" } : {}) } });
        if (giveUp) out.failed++;
      } else {
        // A sent receipt whose link is not ready yet is asked again a little later (status "sent").
        await tx.fiscalReceipt.update({ where: { id: row.id }, data: { status: r.status, lastError: null, receiptUrl: r.url ?? null, ...(r.status === "issued" ? {} : { nextAttemptAt: new Date(now.getTime() + 5 * 60_000) }) } });
        if (r.status === "issued") out.issued++;
        else out.sent++;
      }
    });
  }
  return out;
}

export type FiscalProblem = Prisma.FiscalReceiptGetPayload<{ select: typeof problemSelect }>;
const problemSelect = {
  id: true,
  provider: true,
  status: true,
  attempts: true,
  lastError: true,
  totalTiyin: true,
  createdAt: true,
  order: { select: { number: true } },
  store: { select: { id: true, slug: true, name: true } },
} satisfies Prisma.FiscalReceiptSelect;

/** Receipts that should exist by now but do not: failed, manual, or stuck for over 30 minutes. */
const problemWhere = (now: Date): Prisma.FiscalReceiptWhereInput => ({
  OR: [{ status: { in: ["failed", "manual"] } }, { status: { in: ["queued", "sent"] }, createdAt: { lt: new Date(now.getTime() - 30 * 60_000) } }],
});

type Mall = { userId: string; isSuperadmin: boolean };

/** Superadmin only (same rule as the payments page, canPayments). */
export async function mallFiscalProblems(staff: Mall, now = new Date()) {
  if (!staff.isSuperadmin) return null;
  return withDbContext({ userId: staff.userId, storeIds: [], isMallStaff: true }, (tx) =>
    tx.fiscalReceipt.findMany({ where: { ...problemWhere(now), createdAt: { gte: new Date(now.getTime() - 30 * 86_400_000) } }, select: problemSelect, orderBy: { createdAt: "desc" }, take: 300 }),
  );
}

export async function storeFiscalProblems(storeId: string, now = new Date()) {
  return withDbContext(asStore(storeId), (tx) => tx.fiscalReceipt.findMany({ where: { storeId, ...problemWhere(now) }, select: problemSelect, orderBy: { createdAt: "desc" }, take: 50 }));
}

/** Mall staff: try a failed Click receipt again now; mark a manual one as printed by the store. */
export async function retryReceipt(staff: Mall, id: unknown): Promise<boolean> {
  if (!staff.isSuperadmin) return false;
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return false;
  return withDbContext({ userId: staff.userId, storeIds: [], isMallStaff: true }, async (tx) => {
    const r = await tx.fiscalReceipt.updateMany({ where: { id, provider: "click", status: "failed" }, data: { status: "queued", attempts: 0, nextAttemptAt: new Date() } });
    if (r.count) await tx.auditLog.createMany({ data: [{ actorId: staff.userId, actorKind: "staff", action: "fiscal.retry", entity: "fiscal_receipt", entityId: id }] });
    return r.count === 1;
  });
}

export async function markManualIssued(staff: Mall, id: unknown): Promise<boolean> {
  if (!staff.isSuperadmin) return false;
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return false;
  return withDbContext({ userId: staff.userId, storeIds: [], isMallStaff: true }, async (tx) => {
    const r = await tx.fiscalReceipt.updateMany({ where: { id, status: { in: ["manual", "failed"] } }, data: { status: "issued", lastError: "issued by the store's cash register" } });
    if (r.count) await tx.auditLog.createMany({ data: [{ actorId: staff.userId, actorKind: "staff", action: "fiscal.manual", entity: "fiscal_receipt", entityId: id }] });
    return r.count === 1;
  });
}

/** For the customer's order page: the receipt link once there is one. */
export async function receiptLinkFor(tx: Tx, orderId: string): Promise<string | null> {
  const r = await tx.fiscalReceipt.findFirst({ where: { orderId, status: "issued", receiptUrl: { not: null } }, select: { receiptUrl: true } });
  return r?.receiptUrl ?? null;
}
