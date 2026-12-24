import "server-only";
// "Content older than 30 days" (1.2.0; F20): the last time a store's card, a
// product or a promotion changed, or the store said "everything is still right".
// Saying so touches stores.updated_at, so there is one date and no extra column.
import type { Prisma } from "@/generated/prisma/client";
import { withDbContext } from "./db";
import type { TenantActor } from "./tenant";

export const STALE_DAYS = 30;
type Tx = Prisma.TransactionClient;

/** Days since the newest content change of each store (whole days, rounded down). */
export async function contentAge(tx: Tx, storeIds: string[], now = new Date()): Promise<Map<string, number>> {
  if (!storeIds.length) return new Map();
  const stores = await tx.store.findMany({ where: { id: { in: storeIds } }, select: { id: true, updatedAt: true } });
  const products = await tx.product.groupBy({ by: ["storeId"], where: { storeId: { in: storeIds } }, _max: { updatedAt: true } });
  const promotions = await tx.promotion.groupBy({ by: ["storeId"], where: { storeId: { in: storeIds } }, _max: { updatedAt: true } });
  const newest = new Map(stores.map((s) => [s.id, s.updatedAt.getTime()]));
  for (const r of [...products, ...promotions]) {
    if (r.storeId && r._max.updatedAt) newest.set(r.storeId, Math.max(newest.get(r.storeId) ?? 0, r._max.updatedAt.getTime()));
  }
  return new Map([...newest].map(([id, at]) => [id, Math.max(0, Math.floor((now.getTime() - at) / 86_400_000))]));
}

const asStore = (a: Pick<TenantActor, "userId" | "storeId">) => ({ userId: a.userId, storeIds: [a.storeId], isMallStaff: false });

export async function myContentAge(a: Pick<TenantActor, "userId" | "storeId">, now = new Date()): Promise<number> {
  return withDbContext(asStore(a), async (tx) => (await contentAge(tx, [a.storeId], now)).get(a.storeId) ?? 0);
}

/** "Everything is still right": the reminder goes away for 30 days; audited. */
export async function confirmContent(a: Pick<TenantActor, "userId" | "storeId">): Promise<void> {
  await withDbContext(asStore(a), async (tx) => {
    await tx.store.updateMany({ where: { id: a.storeId }, data: { updatedAt: new Date() } });
    await tx.auditLog.createMany({ data: [{ actorId: a.userId, actorKind: "staff", action: "content.confirm", entity: "store", entityId: a.storeId, storeId: a.storeId }] });
  });
}
