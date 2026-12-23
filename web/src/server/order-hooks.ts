import "server-only";
// What a payment does to its order (Stage 10). Called inside the webhook's
// transaction (payments.ts prismaRepo), so the payment and the order change together.
import type { Prisma } from "@/generated/prisma/client";
import { moveStock } from "./stock";

type Tx = Prisma.TransactionClient;

/** The order is no longer waiting for money (cancelled or expired): refuse to take it. */
export class OrderClosedError extends Error {
  constructor() {
    super("order is not waiting for payment");
  }
}

/** Gives back the stock an order holds. Safe to call twice. */
export async function releaseOrderStock(tx: Tx, order: { id: string; storeId: string }) {
  const held = await tx.orderItem.findMany({ where: { orderId: order.id, reserved: true }, select: { id: true, variantId: true, qty: true } });
  for (const line of held) {
    await moveStock(tx, { storeId: order.storeId, variantId: line.variantId, kind: "release", qty: line.qty, refType: "order", refId: order.id });
    await tx.orderItem.update({ where: { id: line.id }, data: { reserved: false } });
  }
}

/** Money arrived: the store may start preparing the order. */
export async function orderPaid(tx: Tx, orderId: string, at: Date) {
  const r = await tx.order.updateMany({ where: { id: orderId, status: "pending_payment" }, data: { status: "new", paidAt: at } });
  if (r.count === 0) throw new OrderClosedError();
}

/**
 * The provider returned the money: an order not yet handed over is cancelled and
 * its stock freed; for a collected order the accepted return closes (Stage 12).
 */
export async function orderRefunded(tx: Tx, orderId: string, at: Date) {
  const o = await tx.order.findUnique({ where: { id: orderId }, select: { id: true, storeId: true, status: true } });
  if (o?.status === "picked_up") {
    await tx.return.updateMany({ where: { orderId, status: "approved", refundMethod: "provider" }, data: { status: "refunded", refundedAt: at } });
    return;
  }
  if (!o || o.status === "cancelled") return;
  await tx.order.update({ where: { id: o.id }, data: { status: "cancelled", cancelledAt: at, cancelReason: "refunded" } });
  await releaseOrderStock(tx, o);
}

/**
 * A paid order may be refunded through the provider until it is handed over;
 * after that only when the store accepted a whole return for it (Stage 12).
 * Takes a row lock on the order until the caller's transaction ends.
 */
export async function orderRefundable(tx: Tx, orderId: string): Promise<boolean> {
  // Lock the order row for the rest of this transaction, so a refund and a
  // hand-over cannot both pass: the hand-over's UPDATE waits for this one, and
  // a refund that waited sees "picked_up" (Codex review of PR #9).
  await tx.$queryRaw`SELECT id FROM orders WHERE id = ${orderId}::uuid FOR UPDATE`;
  const o = await tx.order.findUnique({ where: { id: orderId }, select: { status: true } });
  if (!o) return false;
  if (o.status !== "picked_up") return true;
  return (await tx.return.count({ where: { orderId, status: "approved", refundMethod: "provider" } })) > 0;
}
