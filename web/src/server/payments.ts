import "server-only";
// Store payment connections (Stage 8; PRD F22, F31; ARCHITECTURE 5.1).
// Two kinds of callers:
//   * the store cabinet (a person, with a fresh 2FA code for key changes);
//   * the providers' webhooks (no person: the store comes from the URL and is
//     proven by its key, so they run in that store's database context only).
// Secrets are decrypted only here, only in memory, only for the moment needed.

import { timingSafeEqual } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import type { FieldErrors } from "@/lib/catalog";
import { clickError, clickSignValid, clickWellFormed, handleClick, type ClickAnswer, type ClickParams } from "@/lib/click";
import { handlePayme, paymeAuthError, paymeKeyFromHeader, paymeSystemError, type PaymentRepo, type PaymeResponse, type RepoPayment, type RepoTxn } from "@/lib/payme";
import {
  GRACE_HOURS,
  PAYMENT_TTL_MIN,
  TEST_AMOUNT_UZS,
  clickCheckoutUrl,
  fingerprintOf,
  isProvider,
  keyAccepted,
  parseCredentialInput,
  paymeCheckoutUrl,
  toTiyin,
  type Provider,
} from "@/lib/payments";
import { atmosCreateInvoice, atmosInvoiceState, type AtmosKeys } from "./atmos";
import { withDbContext } from "./db";
import { takeToken } from "./rate-limit";
import { queueReceipt } from "./fiscal";
import { OrderClosedError, orderPaid, orderRefundable, orderRefunded } from "./order-hooks";
import { keyringFromEnv, openSecret, sealSecret, secretAad } from "./payment-crypto";
import { verifyStepUp, type StepUpResult } from "./step-up";
import type { TenantContext } from "./tenant";

type Tx = Prisma.TransactionClient;

export type PayActor = { userId: string; storeId: string; canManage: boolean; paymentsEnabled: boolean };

export function payActor(t: TenantContext): PayActor | null {
  return t.store
    ? { userId: t.session.userId, storeId: t.store.id, canManage: t.perms.canManagePayments, paymentsEnabled: t.perms.paymentsEnabled }
    : null;
}

const asPerson = (a: PayActor) => ({ userId: a.userId, storeIds: [a.storeId], isMallStaff: false });
const asStore = (storeId: string) => ({ userId: null, storeIds: [storeId], isMallStaff: false });
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;

export type PayResult = { ok: true; id?: string; url?: string } | { ok: false; errors: FieldErrors };
const fail = (code: string, field = "_form"): PayResult => ({ ok: false, errors: { [field]: code } });

const STEP_UP_ERROR: Record<Exclude<StepUpResult, "ok">, string> = {
  noTwoFactor: "twoFactorRequired",
  badCode: "badCode",
  tooMany: "tooManyAttempts",
};

/** Key metadata for the cabinet. The ciphertext is never selected for a page. */
const KEY_VIEW = {
  id: true,
  provider: true,
  version: true,
  status: true,
  publicConfig: true,
  fingerprint: true,
  createdAt: true,
  testedAt: true,
  activatedAt: true,
  retiredAt: true,
  graceUntil: true,
  revokedAt: true,
  revokeReason: true,
} satisfies Prisma.PaymentCredentialSelect;

export type KeyView = Prisma.PaymentCredentialGetPayload<{ select: typeof KEY_VIEW }>;

async function audit(tx: Tx, actorId: string | null, storeId: string, action: string, entity: string, entityId: string, after: unknown, ip?: string) {
  await tx.auditLog.createMany({
    data: [{ actorId, actorKind: actorId ? "staff" : "system", action, entity, entityId, storeId, before: Prisma.DbNull, after: json(after), ip: ip ?? null }],
  });
}

async function event(tx: Tx, credentialId: string, storeId: string, kind: string, actorId: string | null, ip?: string, reason?: string) {
  await tx.paymentCredentialEvent.create({ data: { credentialId, storeId, event: kind, actorId, ip: ip ?? null, reason: reason ?? null } });
}

// ------------------------------------------------------------------ cabinet reads

export async function listKeys(a: PayActor): Promise<KeyView[]> {
  return withDbContext(asPerson(a), (tx) =>
    tx.paymentCredential.findMany({ where: { storeId: a.storeId }, select: KEY_VIEW, orderBy: [{ provider: "asc" }, { version: "desc" }] }),
  );
}

export async function listKeyEvents(a: PayActor, take = 30) {
  return withDbContext(asPerson(a), (tx) =>
    tx.paymentCredentialEvent.findMany({
      where: { storeId: a.storeId },
      orderBy: { at: "desc" },
      take,
      select: { id: true, event: true, at: true, reason: true, credential: { select: { provider: true, version: true } } },
    }),
  );
}

export async function listPayments(a: PayActor, take = 20) {
  return withDbContext(asPerson(a), (tx) =>
    tx.payment.findMany({
      where: { storeId: a.storeId },
      orderBy: { createdAt: "desc" },
      take,
      select: { id: true, provider: true, purpose: true, amountUzs: true, status: true, createdAt: true, paidAt: true, credential: { select: { version: true } } },
    }),
  );
}

// ------------------------------------------------------------------ cabinet writes

async function stepUp(a: PayActor, code: unknown): Promise<PayResult | null> {
  const r = await verifyStepUp("cabinet", a.userId, code);
  return r === "ok" ? null : fail(STEP_UP_ERROR[r], r === "badCode" ? "code" : "_form");
}

/** A new key version: pending until a test payment succeeds and it is activated. */
export async function addKey(a: PayActor, raw: Record<string, unknown>, code: unknown, ip: string): Promise<PayResult> {
  if (!a.canManage) return fail("forbidden");
  const parsed = parseCredentialInput(raw);
  if (!parsed.ok) return { ok: false, errors: parsed.errors as FieldErrors };
  const denied = await stepUp(a, code);
  if (denied) return denied;
  const input = parsed.value;
  const sealed = sealSecret(input.secret, secretAad(a.storeId, input.provider), keyringFromEnv());
  const row = await withDbContext(asPerson(a), async (tx) => {
    const key = await tx.paymentCredential.create({
      data: {
        storeId: a.storeId,
        provider: input.provider,
        version: 0, // set by the trigger
        publicConfig: json(input.publicConfig),
        secretCiphertext: sealed.ciphertext,
        masterKeyId: sealed.masterKeyId,
        fingerprint: fingerprintOf(input),
        createdById: a.userId,
      },
      select: { id: true, version: true },
    });
    await event(tx, key.id, a.storeId, "created", a.userId, ip);
    await audit(tx, a.userId, a.storeId, "payment_key.create", "payment_key", key.id, { provider: input.provider, version: key.version, publicConfig: input.publicConfig }, ip);
    return key;
  });
  return { ok: true, id: row.id };
}

/** pending + tested -> active; the old active key of that provider retires with a grace time. */
export async function activateKey(a: PayActor, id: unknown, code: unknown, ip: string): Promise<PayResult> {
  if (!a.canManage) return fail("forbidden");
  if (typeof id !== "string") return fail("notFound");
  const denied = await stepUp(a, code);
  if (denied) return denied;
  return withDbContext(asPerson(a), async (tx) => {
    const key = await tx.paymentCredential.findFirst({ where: { id, storeId: a.storeId }, select: { id: true, provider: true, status: true, testedAt: true, version: true } });
    if (!key) return fail("notFound");
    if (key.status !== "pending") return fail("notPending");
    if (!key.testedAt) return fail("notTested");
    const now = new Date();
    const old = await tx.paymentCredential.findFirst({ where: { storeId: a.storeId, provider: key.provider, status: "active" }, select: { id: true } });
    if (old) {
      await tx.paymentCredential.update({ where: { id: old.id }, data: { status: "retired", retiredAt: now, graceUntil: new Date(now.getTime() + GRACE_HOURS * 3_600_000) } });
      await event(tx, old.id, a.storeId, "retired", a.userId, ip);
    }
    await tx.paymentCredential.update({ where: { id: key.id }, data: { status: "active", activatedAt: now } });
    await event(tx, key.id, a.storeId, "activated", a.userId, ip);
    await audit(tx, a.userId, a.storeId, "payment_key.activate", "payment_key", key.id, { provider: key.provider, version: key.version, retired: old?.id ?? null }, ip);
    return { ok: true, id: key.id } as PayResult;
  });
}

/** Stops a key at once (S11). Allowed even when key management is switched off: a leaked key must stop. */
export async function revokeKey(a: PayActor, id: unknown, reason: unknown, code: unknown, ip: string): Promise<PayResult> {
  if (typeof id !== "string") return fail("notFound");
  const why = typeof reason === "string" ? reason.trim().slice(0, 300) : "";
  if (why.length < 3) return fail("reasonRequired", "reason");
  const denied = await stepUp(a, code);
  if (denied) return denied;
  return withDbContext(asPerson(a), async (tx) => {
    const key = await tx.paymentCredential.findFirst({ where: { id, storeId: a.storeId }, select: { id: true, status: true, provider: true, version: true } });
    if (!key) return fail("notFound");
    if (key.status === "revoked") return fail("alreadyRevoked");
    await tx.paymentCredential.update({ where: { id: key.id }, data: { status: "revoked", revokedAt: new Date(), revokedById: a.userId, revokeReason: why } });
    await event(tx, key.id, a.storeId, "revoked", a.userId, ip, why);
    await audit(tx, a.userId, a.storeId, "payment_key.revoke", "payment_key", key.id, { provider: key.provider, version: key.version, reason: why }, ip);
    return { ok: true, id: key.id } as PayResult;
  });
}

// ------------------------------------------------------------------ checkout

function originOf(name: "CABINET_ORIGIN" | "SITE_ORIGIN"): string {
  const v = process.env[name]?.trim();
  if (v) return v.replace(/\/$/, "");
  const admin = process.env.ADMIN_ORIGIN?.trim() || "http://admin.localhost:3000";
  return name === "CABINET_ORIGIN" ? admin.replace("://admin.", "://kabinet.") : admin.replace("://admin.", "://");
}

/** The plain merchant secret of a key (server only; never logged or sent to a browser). */
export function decryptKey(k: { storeId: string; provider: string; secretCiphertext: string; masterKeyId: string }): string {
  return openSecret(k.secretCiphertext, k.masterKeyId, secretAad(k.storeId, k.provider), keyringFromEnv());
}

/** A 1 000 so'm test payment with the newest pending key (or the active one), paid by the store owner's own card. */
export async function startTestPayment(a: PayActor, provider: unknown, locale: string): Promise<PayResult> {
  if (!a.canManage) return fail("forbidden");
  if (!isProvider(provider)) return fail("invalid", "provider");
  const lang = locale === "ru" ? "ru" : "uz";
  const created = await withDbContext(asPerson(a), async (tx) => {
    const key =
      (await tx.paymentCredential.findFirst({ where: { storeId: a.storeId, provider, status: "pending" }, orderBy: { version: "desc" } })) ??
      (await tx.paymentCredential.findFirst({ where: { storeId: a.storeId, provider, status: "active" } }));
    if (!key) return null;
    const payment = await tx.payment.create({
      data: {
        storeId: a.storeId,
        provider,
        credentialId: key.id,
        purpose: "test",
        amountUzs: TEST_AMOUNT_UZS,
        createdById: a.userId,
        expiresAt: new Date(Date.now() + PAYMENT_TTL_MIN * 60_000),
      },
      select: { id: true },
    });
    return { key, payment };
  });
  if (!created) return fail("noKey", "provider");
  const { key, payment } = created;
  const returnUrl = `${originOf("CABINET_ORIGIN")}/${locale}/payments?p=${payment.id}`;
  const url = await createCheckout(a.storeId, key, { id: payment.id, amountUzs: TEST_AMOUNT_UZS }, returnUrl, lang, "POYTAXT test");
  if (!url) return fail("providerDown");
  return { ok: true, id: payment.id, url };
}

type CheckoutKey = { id: string; provider: Provider; storeId: string; publicConfig: unknown; secretCiphertext: string; masterKeyId: string };

/**
 * The provider page for one payment row: a Payme or Click link, or an ATMOS
 * invoice (with its transaction row). Saves the link on the payment. null = provider down.
 */
export async function createCheckout(storeId: string, key: CheckoutKey, payment: { id: string; amountUzs: number }, returnUrl: string, lang: "uz" | "ru", title: string): Promise<string | null> {
  const cfg = key.publicConfig as Record<string, string>;
  let url: string;
  if (key.provider === "payme") {
    url = paymeCheckoutUrl({ host: process.env.PAYME_CHECKOUT_URL || "https://checkout.paycom.uz", merchantId: cfg.merchantId, paymentId: payment.id, amountUzs: payment.amountUzs, lang, returnUrl });
  } else if (key.provider === "click") {
    url = clickCheckoutUrl({ host: process.env.CLICK_CHECKOUT_URL || "https://my.click.uz", serviceId: cfg.serviceId, merchantId: cfg.merchantId, paymentId: payment.id, amountUzs: payment.amountUzs, returnUrl });
  } else {
    const secret = JSON.parse(decryptKey(key)) as { consumerKey: string; consumerSecret: string };
    const keys: AtmosKeys = { ...secret, storeId: cfg.storeId };
    let inv: { paymentId: string; url: string };
    try {
      inv = await atmosCreateInvoice(key.id, keys, { requestId: payment.id, account: payment.id, amountTiyin: toTiyin(payment.amountUzs), successUrl: returnUrl, title, ttlMin: PAYMENT_TTL_MIN });
    } catch {
      return null;
    }
    await withDbContext(asStore(storeId), (tx) => atmosRecordInvoice(tx, payment.id, key.id, storeId, inv));
    url = inv.url;
  }
  await withDbContext(asStore(storeId), (tx) => tx.payment.update({ where: { id: payment.id }, data: { checkoutUrl: url } }));
  return url;
}

async function atmosRecordInvoice(tx: Tx, paymentId: string, credentialId: string, storeId: string, inv: { paymentId: string; url: string }) {
  const p = await tx.payment.findUniqueOrThrow({ where: { id: paymentId }, select: { amountUzs: true } });
  await tx.paymentTransaction.create({
    data: { paymentId, storeId, provider: "atmos", credentialId, providerTxnId: inv.paymentId, state: 1, amountTiyin: BigInt(toTiyin(p.amountUzs)), createTime: BigInt(Date.now()) },
  });
  await tx.payment.update({ where: { id: paymentId }, data: { status: "pending", providerRef: inv.paymentId } });
}

/**
 * ATMOS has no signed callback for invoices: our server asks ATMOS. Called when
 * the shopper comes back and by the reconciliation script. Safe to call often.
 */
export async function syncAtmosPayment(storeId: string, paymentId: string): Promise<string | null> {
  const row = await withDbContext(asStore(storeId), (tx) =>
    tx.payment.findFirst({ where: { id: paymentId, storeId, provider: "atmos" }, include: { credential: true } }),
  );
  if (!row || row.status !== "pending" || !row.providerRef) return row?.status ?? null;
  // A revoked key stops everything, including checks of older invoices.
  if (!keyAccepted(row.credential, new Date())) return row.status;
  const secret = JSON.parse(decryptKey(row.credential)) as { consumerKey: string; consumerSecret: string };
  const cfg = row.credential.publicConfig as Record<string, string>;
  const state = await atmosInvoiceState(row.credential.id, { ...secret, storeId: cfg.storeId }, row.providerRef, toTiyin(row.amountUzs));
  if (state === "open") return row.status;
  return withDbContext(asStore(storeId), async (tx) => {
    const repo = prismaRepo(tx, storeId, "atmos");
    const t = await repo.liveTxnOf(paymentId);
    if (!t || t.state !== 1) return (await tx.payment.findUnique({ where: { id: paymentId }, select: { status: true } }))?.status ?? null;
    if (state === "paid") await repo.performTxn(t, BigInt(Date.now()));
    else await repo.cancelTxn(t, BigInt(Date.now()), 2);
    return (await tx.payment.findUnique({ where: { id: paymentId }, select: { status: true } }))?.status ?? null;
  });
}

/**
 * The periodic clean-up (npm run payments:reconcile, every few minutes):
 *   * an ATMOS payment still pending is asked about again (we never trust the redirect);
 *   * a payment nobody started paying before it expired is closed as cancelled.
 *   * a Click transaction prepared but never completed is closed an hour after its
 *     payment expired (a late Complete then gets -9), so its order can expire too.
 * A Payme transaction that is open is left alone: Payme cancels it (12 h timeout).
 * `storeIds` limits the run to some stores (tests); the timer runs it for all.
 */
export async function reconcilePayments(now = new Date(), storeIds?: string[]): Promise<{ atmosChecked: number; atmosFailed: number; expired: number; clickClosed: number }> {
  const system = { userId: null, storeIds: [], isMallStaff: true };
  const scope = storeIds ? { storeId: { in: storeIds } } : {};
  const pendingAtmos = await withDbContext(system, (tx) =>
    tx.payment.findMany({
      where: { ...scope, provider: "atmos", status: "pending", createdAt: { gte: new Date(now.getTime() - 7 * 86_400_000) } },
      select: { id: true, storeId: true },
      take: 200,
    }),
  );
  let atmosFailed = 0;
  for (const p of pendingAtmos) {
    try {
      await syncAtmosPayment(p.storeId, p.id);
    } catch {
      atmosFailed++;
    }
  }
  const expired = await withDbContext(system, async (tx) => {
    const stale = await tx.payment.findMany({ where: { ...scope, status: "created", expiresAt: { lt: now } }, select: { id: true, storeId: true }, take: 1000 });
    if (stale.length === 0) return 0;
    const r = await tx.payment.updateMany({ where: { id: { in: stale.map((s) => s.id) }, status: "created" }, data: { status: "cancelled", cancelledAt: now } });
    return r.count;
  });
  const hungClick = await withDbContext(system, (tx) =>
    tx.paymentTransaction.findMany({
      where: { ...scope, provider: "click", state: 1, payment: { expiresAt: { lt: new Date(now.getTime() - 3_600_000) } } },
      select: { id: true, storeId: true },
      take: 200,
    }),
  );
  let clickClosed = 0;
  for (const h of hungClick) {
    clickClosed += await withDbContext(asStore(h.storeId), async (tx) => {
      const t = await tx.paymentTransaction.findFirst({ where: { id: h.id, storeId: h.storeId, state: 1 }, select: TXN_SELECT });
      if (!t) return 0;
      await prismaRepo(tx, h.storeId, "click").cancelTxn(t, BigInt(now.getTime()), 4);
      return 1;
    });
  }
  return { atmosChecked: pendingAtmos.length, atmosFailed, expired, clickClosed };
}

/** For the cabinet's "?p=" return page: the payment's status after the provider sent the shopper back. */
export async function paymentStatusForStore(a: PayActor, paymentId: unknown): Promise<{ id: string; status: string; provider: Provider; amountUzs: number } | null> {
  if (typeof paymentId !== "string" || !/^[0-9a-f-]{36}$/i.test(paymentId)) return null;
  const p = await withDbContext(asPerson(a), (tx) =>
    tx.payment.findFirst({ where: { id: paymentId, storeId: a.storeId }, select: { id: true, status: true, provider: true, amountUzs: true } }),
  );
  if (!p) return null;
  if (p.provider === "atmos" && p.status === "pending") {
    try {
      p.status = (await syncAtmosPayment(a.storeId, p.id)) ?? p.status;
    } catch {
      // ATMOS unreachable: the page shows "pending"; the reconciliation script retries.
    }
  }
  return p;
}

// ------------------------------------------------------------------ webhook repository

const TXN_SELECT = {
  id: true,
  seq: true,
  paymentId: true,
  providerTxnId: true,
  state: true,
  amountTiyin: true,
  providerTime: true,
  createTime: true,
  performTime: true,
  cancelTime: true,
  reason: true,
} satisfies Prisma.PaymentTransactionSelect;

/** The protocol's database work for one store and provider, inside the caller's transaction. */
export function prismaRepo(tx: Tx, storeId: string, provider: Provider): PaymentRepo {
  return {
    async payment(id) {
      const p = await tx.payment.findFirst({
        where: { id, storeId, provider },
        select: { id: true, amountUzs: true, status: true, credentialId: true, expiresAt: true, receipt: true },
      });
      return p ? { ...p, receipt: p.receipt ?? null } : null;
    },
    async txnByProviderId(providerTxnId) {
      return tx.paymentTransaction.findFirst({ where: { provider, providerTxnId, storeId }, select: TXN_SELECT });
    },
    async liveTxnOf(paymentId) {
      return tx.paymentTransaction.findFirst({ where: { paymentId, storeId, state: { in: [1, 2] } }, select: TXN_SELECT });
    },
    async createTxn(p: RepoPayment, d) {
      // Lock the payment row: two requests for one payment queue up here.
      await tx.$queryRaw`SELECT id FROM payments WHERE id = ${p.id}::uuid FOR UPDATE`;
      const t = await tx.paymentTransaction.create({
        data: { paymentId: p.id, storeId, provider, credentialId: d.signerId, providerTxnId: d.providerTxnId, state: 1, amountTiyin: BigInt(toTiyin(p.amountUzs)), providerTime: d.providerTime, createTime: d.createTime },
        select: TXN_SELECT,
      });
      await tx.payment.updateMany({ where: { id: p.id, status: "created" }, data: { status: "pending" } });
      return t;
    },
    async performTxn(t: RepoTxn, time) {
      // Two performs at once (provider retry, reconcile + return page): the second
      // waits on the payment row, then finds the transaction already performed and
      // answers with it instead of paying again (S18 review).
      await tx.$queryRaw`SELECT id FROM payments WHERE id = ${t.paymentId}::uuid FOR UPDATE`;
      const moved = await tx.paymentTransaction.updateMany({ where: { id: t.id, state: 1 }, data: { state: 2, performTime: time } });
      const done = await tx.paymentTransaction.findUniqueOrThrow({ where: { id: t.id }, select: TXN_SELECT });
      if (moved.count === 0) {
        if (done.state === 2) return done;
        throw new Error("payments: the transaction was cancelled meanwhile");
      }
      const p = await tx.payment.update({
        where: { id: t.paymentId },
        data: { status: "paid", paidAt: new Date(Number(time)) },
        select: { id: true, purpose: true, credentialId: true, amountUzs: true, orderId: true },
      });
      // An order that was cancelled or expired meanwhile refuses the money (the provider cancels).
      if (p.purpose === "order" && p.orderId) {
        await orderPaid(tx, p.orderId, new Date(Number(time)));
        // Stage 11: the receipt goes into the outbox in the same transaction as the money.
        await queueReceipt(tx, { id: p.id, storeId, orderId: p.orderId, provider, amountUzs: p.amountUzs });
      }
      if (p.purpose === "test") {
        const key = await tx.paymentCredential.findUnique({ where: { id: p.credentialId }, select: { testedAt: true } });
        if (key && !key.testedAt) {
          await tx.paymentCredential.update({ where: { id: p.credentialId }, data: { testedAt: new Date() } });
          await event(tx, p.credentialId, storeId, "tested", null);
        }
      }
      await audit(tx, null, storeId, "payment.paid", "payment", p.id, { provider, purpose: p.purpose, amountUzs: p.amountUzs, txn: t.providerTxnId });
      return done;
    },
    async cancelTxn(t: RepoTxn, time, reason) {
      const performed = t.state === 2;
      const done = await tx.paymentTransaction.update({ where: { id: t.id }, data: { state: performed ? -2 : -1, cancelTime: time, reason }, select: TXN_SELECT });
      if (performed) {
        const p = await tx.payment.update({ where: { id: t.paymentId }, data: { status: "refunded", cancelledAt: new Date(Number(time)) }, select: { orderId: true } });
        if (p.orderId) await orderRefunded(tx, p.orderId, new Date(Number(time)));
        await audit(tx, null, storeId, "payment.refunded", "payment", t.paymentId, { provider, reason, txn: t.providerTxnId });
      } else {
        // Not paid: the payment can be tried again until it expires.
        await tx.payment.updateMany({ where: { id: t.paymentId, status: "pending" }, data: { status: "created" } });
      }
      return done;
    },
    async canCancelPerformed(paymentId) {
      // Test payments may always be returned; an order only until it is handed over.
      const p = await tx.payment.findUnique({ where: { id: paymentId }, select: { orderId: true } });
      return p?.orderId ? orderRefundable(tx, p.orderId) : true;
    },
    async txnsBetween(from, to) {
      return tx.paymentTransaction.findMany({ where: { storeId, provider, createTime: { gte: from, lte: to } }, select: TXN_SELECT, orderBy: { createTime: "asc" } });
    },
  };
}

/** A refund we started ourselves (Click reversal): the performed transaction is cancelled as the webhook would. */
export async function refundPerformedPayment(tx: Tx, storeId: string, provider: Provider, paymentId: string, reason: number): Promise<boolean> {
  const t = await tx.paymentTransaction.findFirst({ where: { paymentId, storeId, state: 2 }, select: TXN_SELECT });
  if (!t) return false;
  await prismaRepo(tx, storeId, provider).cancelTxn(t, BigInt(Date.now()), reason);
  return true;
}

type SignerKey = { id: string; status: string; graceUntil: Date | null; secretCiphertext: string; masterKeyId: string; storeId: string; provider: string; publicConfig: unknown };

async function signerKeys(tx: Tx, storeId: string, provider: Provider): Promise<SignerKey[]> {
  const now = new Date();
  const rows = await tx.paymentCredential.findMany({
    where: { storeId, provider, status: { in: ["pending", "active", "retired"] } },
    select: { id: true, status: true, graceUntil: true, secretCiphertext: true, masterKeyId: true, storeId: true, provider: true, publicConfig: true },
    orderBy: { version: "desc" },
  });
  return rows.filter((k) => keyAccepted(k, now));
}

const sameText = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

const isUniqueViolation = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

/** One Payme JSON-RPC call for store `storeId`. Always answers (HTTP 200). */
export async function paymeWebhook(storeId: string, authorization: string | null, body: unknown): Promise<PaymeResponse> {
  const id = typeof body === "object" && body !== null ? (body as { id?: unknown }).id ?? null : null;
  const given = paymeKeyFromHeader(authorization);
  if (!given) return paymeAuthError(id);
  try {
    return await withDbContext(asStore(storeId), async (tx) => {
      const keys = await signerKeys(tx, storeId, "payme");
      const signer = keys.find((k) => sameText(decryptKey(k), given));
      if (!signer) return paymeAuthError(id);
      // The store's budget is spent only by calls that carry its key, so a flood of
      // unsigned requests cannot starve Payme's real calls (the route limits per IP).
      if (!takeToken(`pay:payme:${storeId}`, 600, 60_000)) return paymeSystemError(id);
      return handlePayme(body, prismaRepo(tx, storeId, "payme"), signer);
    });
  } catch (e) {
    // Two calls raced for one payment: the database refused the second.
    if (isUniqueViolation(e) || e instanceof OrderClosedError) return { jsonrpc: "2.0", id, error: { code: -31008, message: { uz: "Amalni bajarib bo'lmaydi", ru: "Невозможно выполнить операцию", en: "Unable to perform operation" } } };
    console.error("payme webhook failed", e instanceof Error ? e.message : e);
    return paymeSystemError(id);
  }
}

/** One Click Prepare/Complete call for store `storeId`. */
export async function clickWebhook(storeId: string, params: ClickParams): Promise<ClickAnswer> {
  if (!clickWellFormed(params)) return clickError(params, -8);
  try {
    return await withDbContext(asStore(storeId), async (tx) => {
      const keys = await signerKeys(tx, storeId, "click");
      const signer = keys.find((k) => clickSignValid(params, decryptKey(k)));
      if (!signer) return clickError(params, -1);
      if ((signer.publicConfig as { serviceId?: string }).serviceId !== params.service_id) return clickError(params, -8);
      if (!takeToken(`pay:click:${storeId}`, 600, 60_000)) return clickError(params, -7);
      return handleClick(params, prismaRepo(tx, storeId, "click"), signer);
    });
  } catch (e) {
    if (isUniqueViolation(e) || e instanceof OrderClosedError) return clickError(params, -9);
    console.error("click webhook failed", e instanceof Error ? e.message : e);
    return clickError(params, -7);
  }
}

// ------------------------------------------------------------------ mall (superadmin)

/** All stores' keys (metadata only) for the superadmin's overview. */
export async function listAllKeys(staff: { userId: string; isSuperadmin: boolean }) {
  if (!staff.isSuperadmin) return null;
  return withDbContext({ userId: staff.userId, storeIds: [], isMallStaff: true }, (tx) =>
    tx.paymentCredential.findMany({
      where: { status: { in: ["pending", "active", "retired"] } },
      select: { ...KEY_VIEW, store: { select: { id: true, name: true, slug: true, permissions: { select: { paymentsEnabled: true } } } } },
      orderBy: [{ storeId: "asc" }, { provider: "asc" }, { version: "desc" }],
    }),
  );
}

/** The superadmin stops a key (a store's account was compromised, a contract ended). */
export async function mallRevokeKey(staff: { userId: string; isSuperadmin: boolean }, id: unknown, reason: unknown, code: unknown, ip: string): Promise<PayResult> {
  if (!staff.isSuperadmin) return fail("forbidden");
  if (typeof id !== "string") return fail("notFound");
  const why = typeof reason === "string" ? reason.trim().slice(0, 300) : "";
  if (why.length < 3) return fail("reasonRequired", "reason");
  const r = await verifyStepUp("admin", staff.userId, code);
  if (r !== "ok") return fail(STEP_UP_ERROR[r], r === "badCode" ? "code" : "_form");
  return withDbContext({ userId: staff.userId, storeIds: [], isMallStaff: true }, async (tx) => {
    const key = await tx.paymentCredential.findUnique({ where: { id }, select: { id: true, status: true, storeId: true, provider: true, version: true } });
    if (!key) return fail("notFound");
    if (key.status === "revoked") return fail("alreadyRevoked");
    await tx.paymentCredential.update({ where: { id }, data: { status: "revoked", revokedAt: new Date(), revokedById: staff.userId, revokeReason: why } });
    await event(tx, id, key.storeId, "revoked", staff.userId, ip, why);
    await audit(tx, staff.userId, key.storeId, "payment_key.revoke", "payment_key", id, { provider: key.provider, version: key.version, reason: why, by: "mall" }, ip);
    return { ok: true, id } as PayResult;
  });
}
