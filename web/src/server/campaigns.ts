import "server-only";
// Promo messages (1.4.0; F33, S30). A store writes to its own customers, the mall
// to everybody, always only to people who subscribed themselves. The mall approves
// each text; then the timer sends the SMS and the bot fetches its own messages.
//   * a message is marked "sending" before it leaves and never tried again, so a
//     crash can lose one but nobody gets the same advertisement twice;
//   * subscription, the store's rights and the hour are checked again right before each one;
//   * when the provider does not work, nothing is used up: the rest waits.
import { createHmac, timingSafeEqual } from "node:crypto";
import type { FieldErrors, LocalizedText } from "@/lib/catalog";
import { pickText } from "@/lib/catalog";
import { canManageStaff, canReview } from "@/lib/permissions";
import { siteOrigin } from "@/lib/routing";
import { botUsername } from "@/lib/telegram";
import type { Actor } from "./catalog";
import { customerSecret, type SiteCustomer } from "./customer-auth";
import { withDbContext } from "./db";
import { sendSms } from "./sms";
import type { TenantContext } from "./tenant";

export const BODY_MIN = 10;
export const BODY_MAX = 200;
/** ASSUMPTION (#96): advertisements only between these hours, Tashkent time. */
export const SEND_HOURS = { from: 9, to: 21 };
/** ASSUMPTION (#96): one message per store a day, so customers do not leave. */
const PER_STORE_HOURS = 24;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Paid parts of an SMS: 160 or 153 characters each in the plain alphabet, 70 or 67 with Cyrillic. */
export function smsParts(text: string): number {
  const plain = /^[\n\r\x20-\x5a\x5f\x61-\x7a]*$/.test(text);
  const [one, many] = plain ? [160, 153] : [70, 67];
  return text.length <= one ? 1 : Math.ceil(text.length / many);
}

const asMall = (userId: string | null) => ({ userId, storeIds: [], isMallStaff: true });
export type CampaignResult = { ok: true; id?: string; recipients?: number } | { ok: false; errors: FieldErrors };
const fail = (errors: FieldErrors): CampaignResult => ({ ok: false, errors });

export type CampaignActor = { userId: string; storeId: string; enabled: boolean };
/** The store's customer base must be switched on, and promotions allowed. */
export const campaignActor = (t: TenantContext): CampaignActor | null =>
  t.store ? { userId: t.session.userId, storeId: t.store.id, enabled: t.perms.canViewSales && t.perms.canPromote } : null;

/** Plain text on one line; links are refused, because an SMS link is what fraud looks like. */
export function parseBody(raw: unknown): { ok: true; body: string } | { ok: false; error: string } {
  const body = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
  if (body.length < BODY_MIN) return { ok: false, error: "short" };
  if (body.length > BODY_MAX) return { ok: false, error: "tooLong" };
  if (/https?:|www\.|t\.me\/|\b[a-z0-9-]+\.(?:uz|com|ru|net|org|me|link|shop)\b/i.test(body)) return { ok: false, error: "noLinks" };
  return { ok: true, body };
}

const view = { id: true, body: true, status: true, reviewNote: true, recipients: true, overLimit: true, createdAt: true, store: { select: { name: true, unit: true } } } as const;

export async function storeCampaigns(a: CampaignActor) {
  return withDbContext({ userId: a.userId, storeIds: [a.storeId], isMallStaff: false }, async (tx) => {
    const [counts] = await tx.$queryRaw<{ audience: number; sms_used: number; sms_monthly: number }[]>`SELECT * FROM campaign_counts(${a.storeId}::uuid)`;
    const list = await tx.campaign.findMany({ where: { storeId: a.storeId }, select: view, orderBy: { createdAt: "desc" }, take: 20 });
    return { audience: counts.audience, smsUsed: counts.sms_used, smsMonthly: counts.sms_monthly, list };
  });
}

export async function createCampaign(a: CampaignActor, raw: unknown, now = new Date()): Promise<CampaignResult> {
  if (!a.enabled) return fail({ _form: "forbidden" });
  const p = parseBody(raw);
  if (!p.ok) return fail({ body: p.error });
  return withDbContext({ userId: a.userId, storeIds: [a.storeId], isMallStaff: false }, async (tx) => {
    // Two clicks at once must not make two messages.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`campaign-new:${a.storeId}`}, 0))::text`;
    const recent = await tx.campaign.count({ where: { storeId: a.storeId, status: { not: "rejected" }, createdAt: { gt: new Date(now.getTime() - PER_STORE_HOURS * 3_600_000) } } });
    if (recent > 0) return fail({ _form: "oncePerDay" });
    const c = await tx.campaign.create({ data: { storeId: a.storeId, body: p.body, createdBy: a.userId }, select: { id: true } });
    await tx.auditLog.createMany({ data: [{ actorId: a.userId, actorKind: "staff", action: "campaign.create", entity: "campaign", entityId: c.id, storeId: a.storeId, after: { body: p.body } }] });
    return { ok: true, id: c.id } as CampaignResult;
  });
}

// ------------------------------------------------------------------ the mall

export async function campaignQueue(a: Actor) {
  if (!canReview(a.access)) return null;
  return withDbContext(asMall(a.userId), async (tx) => {
    const [mall] = await tx.$queryRaw<{ audience: number }[]>`SELECT audience FROM campaign_counts(NULL)`;
    return {
      mallAudience: mall.audience,
      canWriteForMall: canManageStaff(a.access),
      pending: await tx.campaign.findMany({ where: { status: "pending" }, select: view, orderBy: { createdAt: "asc" }, take: 50 }),
      recent: await tx.campaign.findMany({ where: { storeId: null, status: { not: "pending" } }, select: view, orderBy: { createdAt: "desc" }, take: 5 }),
    };
  });
}

/** Approve (queues the messages) or send back with a reason. */
export async function decideCampaign(a: Actor, id: unknown, approve: boolean, rawNote: unknown): Promise<CampaignResult> {
  if (!canReview(a.access)) return fail({ _form: "forbidden" });
  if (typeof id !== "string" || !UUID.test(id)) return fail({ _form: "notFound" });
  const note = typeof rawNote === "string" ? rawNote.trim().slice(0, 300) : "";
  if (!approve && note.length < 3) return fail({ note: "reasonRequired" });
  return withDbContext(asMall(a.userId), async (tx) => {
    const c = await tx.campaign.findUnique({ where: { id }, select: { storeId: true, body: true, store: { select: { name: true } } } });
    if (!c) return fail({ _form: "notFound" });
    // The mall's own message has no SMS limit: only the superadmin spends that money.
    if (c.storeId === null && !canManageStaff(a.access)) return fail({ _form: "forbidden" });
    let recipients = 0;
    if (approve) {
      const [ok] = await tx.$queryRaw<{ ok: boolean }[]>`SELECT campaign_store_allowed(${c.storeId}::uuid) AS ok`;
      if (!ok.ok) return fail({ _form: "storeOff" });
      // Every copy has the same length: only the signed id in the link differs.
      const parts = smsParts(smsText((c.store?.name as LocalizedText | undefined) ?? null, c.body, "00000000-0000-0000-0000-000000000000"));
      const [r] = await tx.$queryRaw<{ n: number | null }[]>`SELECT campaign_approve(${id}::uuid, ${Boolean(botUsername(process.env.TELEGRAM_BOT_USERNAME))}, ${parts}::int) AS n`;
      if (r.n === null) return fail({ _form: "decided" });
      recipients = r.n;
    } else {
      const done = await tx.campaign.updateMany({ where: { id, status: "pending" }, data: { status: "rejected", reviewNote: note, reviewedBy: a.userId, reviewedAt: new Date() } });
      if (done.count === 0) return fail({ _form: "decided" });
    }
    await tx.auditLog.createMany({ data: [{ actorId: a.userId, actorKind: "staff", action: approve ? "campaign.approve" : "campaign.reject", entity: "campaign", entityId: id, storeId: c.storeId, after: approve ? { recipients } : { note } }] });
    return { ok: true, id, recipients } as CampaignResult;
  });
}

/** The mall's message to every subscriber: superadmin, with a fresh 2FA code (checked by the action). */
export async function createMallCampaign(a: Actor, raw: unknown): Promise<CampaignResult> {
  if (!canManageStaff(a.access)) return fail({ _form: "forbidden" });
  const p = parseBody(raw);
  if (!p.ok) return fail({ body: p.error });
  const id = await withDbContext(asMall(a.userId), async (tx) => {
    const c = await tx.campaign.create({ data: { body: p.body, createdBy: a.userId }, select: { id: true } });
    await tx.auditLog.createMany({ data: [{ actorId: a.userId, actorKind: "staff", action: "campaign.create", entity: "campaign", entityId: c.id, after: { body: p.body } }] });
    return c.id;
  });
  return decideCampaign(a, id, true, "");
}

// ------------------------------------------------------------------ subscription

export async function promoSubscribed(c: SiteCustomer): Promise<boolean> {
  const row = await withDbContext({ userId: null, storeIds: [], isMallStaff: false, customerId: c.id }, (tx) => tx.customer.findUnique({ where: { id: c.id }, select: { promoOptInAt: true } }));
  return Boolean(row?.promoOptInAt);
}

export async function setPromoSubscribed(customerId: string, on: boolean): Promise<void> {
  await withDbContext({ userId: null, storeIds: [], isMallStaff: false, customerId }, (tx) =>
    tx.customer.updateMany({ where: { id: customerId, disabledAt: null, ...(on ? { promoOptInAt: null } : {}) }, data: { promoOptInAt: on ? new Date() : null } }),
  );
}

const mac = (id: Buffer) => createHmac("sha256", customerSecret("promo")).update(id).digest().subarray(0, 9);
/** 34 characters, short enough for an SMS: the customer's id and a 72-bit signature. Works without signing in. */
export const unsubscribeToken = (customerId: string) => {
  const id = Buffer.from(customerId.replace(/-/g, ""), "hex");
  return Buffer.concat([id, mac(id)]).toString("base64url");
};
export function readUnsubscribeToken(token: unknown): string | null {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{34}$/.test(token)) return null;
  const raw = Buffer.from(token, "base64url");
  if (raw.length !== 25 || !timingSafeEqual(mac(raw.subarray(0, 16)), raw.subarray(16))) return null;
  const h = raw.toString("hex", 0, 16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// ------------------------------------------------------------------ sending

export const sendingOpen = (now: Date) => {
  const h = (now.getUTCHours() + 5) % 24;
  return h >= SEND_HOURS.from && h < SEND_HOURS.to;
};

type Out = { id: string; body: string; customer_id: string; phone: string; telegram_id: bigint | null; store_name: LocalizedText | null };

/** Takes messages out of the queue; whoever unsubscribed meanwhile, or whose store lost the right, is skipped. */
async function claim(channel: "sms" | "bot", limit: number, now: Date, only?: string[]): Promise<Out[]> {
  if (!sendingOpen(now)) return [];
  return withDbContext(asMall(null), async (tx) => {
    await tx.$executeRaw`
      UPDATE campaign_messages m SET status = 'skipped' FROM customers c
      WHERE c.id = m.customer_id AND m.status = 'queued' AND (c.promo_opt_in_at IS NULL OR c.disabled_at IS NOT NULL OR NOT campaign_store_allowed(m.store_id))`;
    return tx.$queryRaw<Out[]>`
      WITH next AS (
        SELECT id FROM campaign_messages WHERE status = 'queued' AND channel = ${channel} AND (${only ?? null}::uuid[] IS NULL OR campaign_id = ANY (${only ?? null}::uuid[]))
        ORDER BY created_at, id LIMIT ${limit} FOR UPDATE SKIP LOCKED
      ), taken AS (
        UPDATE campaign_messages m SET status = 'sending' FROM next WHERE m.id = next.id RETURNING m.id, m.campaign_id, m.customer_id
      )
      SELECT t.id, k.body, t.customer_id, c.phone, NULL::bigint AS telegram_id, s.name AS store_name
      FROM taken t JOIN campaigns k ON k.id = t.campaign_id JOIN customers c ON c.id = t.customer_id LEFT JOIN stores s ON s.id = k.store_id`;
  });
}

async function finish(id: string, status: "sent" | "failed" | "refused" | "queued") {
  await withDbContext(asMall(null), (tx) => tx.campaignMessage.updateMany({ where: { id, status: "sending" }, data: status === "sent" ? { status, sentAt: new Date() } : { status } }));
}

const senderName = (store: LocalizedText | null) => (store ? pickText(store, "uz") : "POYTAXT");
const unsubscribeUrl = (customerId: string) => `${siteOrigin(process.env.SITE_ORIGIN, process.env.ADMIN_ORIGIN)}/uz/u/${unsubscribeToken(customerId)}`;
const smsText = (store: LocalizedText | null, body: string, customerId: string) => `${senderName(store)}: ${body}\nObunani bekor qilish: ${unsubscribeUrl(customerId)}`;

/** After this many messages in a row without a clear "sent", the run stops and tries again in 5 minutes. */
const STOP_AFTER = 3;

/**
 * Part of the 5-minute timer: at most `limit` SMS a run. One is taken, sent and
 * settled before the next, so a crash loses at most that one, and somebody who
 * unsubscribes (or 21:00 coming) during a slow run is respected. `only` limits a
 * test to its own messages; `fixed` is a test's clock.
 */
export async function runCampaignSms(limit = 100, fixed?: Date, only?: string[]): Promise<{ sent: number; failed: number }> {
  let sent = 0;
  let failed = 0;
  let badInRow = 0;
  for (let i = 0; i < limit && badInRow < STOP_AFTER; i++) {
    const [m] = await claim("sms", 1, fixed ?? new Date(), only);
    if (!m) break;
    const r = await sendSms(m.phone, smsText(m.store_name, m.body, m.customer_id));
    // The provider itself does not work: this one goes back and the rest waits.
    if (r === "unavailable") {
      await finish(m.id, "queued");
      break;
    }
    await finish(m.id, r === "unknown" ? "failed" : r);
    if (r === "sent") {
      sent++;
      badInRow = 0;
    } else {
      failed++;
      badInRow++;
    }
  }
  return { sent, failed };
}

/** The bot reports what it sent and takes the next messages (it has no database access, S24). */
export async function botOutbox(rawDone: unknown, now = new Date(), only?: string[]): Promise<{ id: string; tg: string; text: string; unsubscribe: string }[]> {
  for (const d of Array.isArray(rawDone) ? rawDone.slice(0, 50) : []) {
    const r = d as { id?: unknown; ok?: unknown } | null;
    if (typeof r?.id === "string" && UUID.test(r.id)) await finish(r.id, r.ok === true ? "sent" : "failed");
  }
  const list = await claim("bot", 10, now, only);
  if (!list.length) return [];
  const links = await withDbContext(asMall(null), (tx) => tx.$queryRaw<{ customer_id: string; telegram_id: bigint }[]>`SELECT customer_id, telegram_id FROM campaign_telegrams(${list.map((m) => m.id)}::uuid[])`);
  const out: { id: string; tg: string; text: string; unsubscribe: string }[] = [];
  for (const m of list) {
    const tg = links.find((l) => l.customer_id === m.customer_id)?.telegram_id;
    // Unlinked since the approval: nothing to send to.
    if (!tg) await finish(m.id, "refused");
    else out.push({ id: m.id, tg: tg.toString(), text: `${senderName(m.store_name)}: ${m.body}`, unsubscribe: unsubscribeUrl(m.customer_id) });
  }
  return out;
}
