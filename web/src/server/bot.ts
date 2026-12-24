import "server-only";
// What the Telegram bot may ask the web app (Stage 6; F7, F8, F19, F29).
// The bot has no database access (S24): it calls /api/internal/bot/* with the
// service token, and everything here runs as db_app under RLS. Answers carry
// raw LocalizedText; the bot picks the language itself.
//
// Tenant mode: an account links its Telegram user with a one-time code from
// the cabinet. Nothing about rights is stored with the link: every request
// reads the account, its store membership and store_permissions again, so a
// removed tenant's next bot request is refused (S20).
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { storeStatus, type LocalizedText, type StoreStatus } from "@/lib/catalog";
import { filterStores } from "@/lib/directory";
import { DEFAULT_STORE_PERMS, storePermsSelect, type StorePerms } from "@/lib/store-perms";
import { prisma, withDbContext } from "./db";
import { listStorePromotions, listLivePromotions } from "./promotions";
import { getPublicStore, listDirectory } from "./public";
import { resolveQr } from "./qr";

/** Shortest service token we accept: 32 characters (e.g. `openssl rand -hex 32` gives 64). */
export const MIN_SERVICE_TOKEN = 32;
/** How long a cabinet link code works. */
export const LINK_TTL_MS = 15 * 60_000;
/** Most stores one search answer lists (a Telegram message, not a page). */
export const BOT_SEARCH_MAX = 8;
/** A Telegram user id: a positive integer below 2^52 (Telegram's own bound). */
const TELEGRAM_ID = /^[1-9][0-9]{0,15}$/;
/** Link codes: 24 characters of base64url (18 random bytes). */
const LINK_CODE = /^[A-Za-z0-9_-]{24}$/;

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** True when the request carries `Authorization: Bearer <BOT_SERVICE_TOKEN>`. Constant time. */
export function serviceAuthorized(header: string | null, token = process.env.BOT_SERVICE_TOKEN): boolean {
  if (!token || token.length < MIN_SERVICE_TOKEN || !header?.startsWith("Bearer ")) return false;
  const given = Buffer.from(sha256(header.slice(7)));
  const want = Buffer.from(sha256(token));
  return timingSafeEqual(given, want);
}

/** A Telegram user id from the bot, or null. Kept as a bigint (ids pass 2^31). */
export function telegramId(raw: unknown): bigint | null {
  const s = typeof raw === "number" ? String(raw) : typeof raw === "string" ? raw.trim() : "";
  return TELEGRAM_ID.test(s) ? BigInt(s) : null;
}

// ------------------------------------------------------------------ public

export type BotStoreHit = { slug: string; name: LocalizedText; unit: string | null };

/** Published stores matching the query (same search as the site), at most BOT_SEARCH_MAX. */
export async function botSearchStores(q: string): Promise<{ total: number; stores: BotStoreHit[] }> {
  const { stores, categories } = await listDirectory();
  const hits = filterStores(stores, categories, { q, locale: "uz" });
  return { total: hits.length, stores: hits.slice(0, BOT_SEARCH_MAX).map((s) => ({ slug: s.slug, name: s.name, unit: s.unit })) };
}

export type BotStoreCard = {
  slug: string;
  name: LocalizedText;
  description: LocalizedText;
  unit: string | null;
  phone: string | null;
  telegram: string | null;
  hours: { open: string; close: string } | null;
  categories: LocalizedText[];
  promotions: number;
};

/** One published store for the bot's card; null when unknown, draft or hidden. */
export async function botStore(slug: string): Promise<BotStoreCard | null> {
  const s = await getPublicStore(slug);
  if (!s) return null;
  const promos = await listLivePromotions({ storeId: s.id, limit: 20 });
  return {
    slug: s.slug,
    name: s.name,
    description: s.description,
    unit: s.unit,
    phone: s.phone,
    telegram: s.telegram,
    hours: s.hours,
    categories: s.categories.map((c) => c.name),
    promotions: promos.length,
  };
}

export type BotPromotion = { id: string; title: LocalizedText; endsAt: string; store: { slug: string; name: LocalizedText; unit: string | null; floor: number | null } | null };

/** Live promotions, mall campaigns first. */
export async function botPromotions(limit = 10): Promise<BotPromotion[]> {
  const rows = await listLivePromotions({ limit });
  return rows.map((p) => ({ id: p.id, title: p.title, endsAt: p.endsAt.toISOString(), store: p.store }));
}

/**
 * A sticker opened in the bot (/start qr-<code>): where the visitor stands.
 * Not counted here: the /q/<code> link already counted the scan before it
 * sent the phone to Telegram.
 */
export async function botQr(code: string): Promise<{ code: string; zoneKey: string | null; label: LocalizedText } | null> {
  const p = await resolveQr(code);
  return p ? { code: p.code, zoneKey: p.zoneKey, label: p.label } : null;
}

// ------------------------------------------------------------------ tenant

/** Cabinet: a new link code for this account (an older open one stops working). Shown once. */
export async function newTelegramLinkCode(userId: string, now = new Date()): Promise<{ code: string; expiresAt: Date }> {
  const code = randomBytes(18).toString("base64url");
  const expiresAt = new Date(now.getTime() + LINK_TTL_MS);
  await withDbContext({ userId, storeIds: [], isMallStaff: false }, (tx) =>
    tx.telegramLinkCode.upsert({
      where: { userId },
      create: { userId, codeHash: sha256(code), expiresAt },
      update: { codeHash: sha256(code), expiresAt, createdAt: now },
      select: { userId: true },
    }),
  );
  return { code, expiresAt };
}

/** Cabinet: is this account linked, and since when. */
export async function telegramLinkOf(userId: string): Promise<{ linkedAt: Date; telegramId: string } | null> {
  const row = await withDbContext({ userId, storeIds: [], isMallStaff: false }, (tx) =>
    tx.telegramLink.findUnique({ where: { userId }, select: { linkedAt: true, telegramId: true } }),
  );
  // The id is shown in the cabinet, so a link made by someone else is noticed (review 2026-12-20).
  return row ? { linkedAt: row.linkedAt, telegramId: row.telegramId.toString() } : null;
}

/** Cabinet: remove the link (and any open code). */
export async function unlinkTelegramAccount(userId: string): Promise<void> {
  await withDbContext({ userId, storeIds: [], isMallStaff: false }, async (tx) => {
    await tx.telegramLink.deleteMany({ where: { userId } });
    await tx.telegramLinkCode.deleteMany({ where: { userId } });
  });
}

/** Bot: the code came back from this Telegram user. */
export async function claimTelegramLink(rawCode: unknown, tgId: bigint): Promise<boolean> {
  if (typeof rawCode !== "string" || !LINK_CODE.test(rawCode)) return false;
  const r = await prisma.$queryRaw<{ u: string | null }[]>`SELECT telegram_link_claim(${sha256(rawCode)}, ${tgId}::bigint) AS u`;
  return Boolean(r[0]?.u);
}

/** Bot: "/unlink". */
export async function unlinkTelegramUser(tgId: bigint): Promise<boolean> {
  const r = await prisma.$queryRaw<{ ok: boolean }[]>`SELECT telegram_unlink(${tgId}::bigint) AS ok`;
  return r[0]?.ok === true;
}

export type BotTenant = {
  store: { slug: string; name: LocalizedText; unit: string | null; status: StoreStatus; completeness: number; phone: string | null; hours: { open: string; close: string } | null };
  perms: Pick<StorePerms, "canEditInfo" | "canEditCatalog" | "canPromote" | "canPromoCode">;
  /** Own promotions with their review state; null when the store may not promote. */
  promotions: { id: string; title: LocalizedText; status: string; startsAt: string; endsAt: string }[] | null;
};

/** Why a linked Telegram user gets nothing: not linked, or the account lost its store access. */
export type BotTenantResult = { ok: true; tenant: BotTenant } | { ok: false; error: "notLinked" | "noAccess" };

/**
 * Bot: the tenant view for a Telegram user, read fresh on every call. A
 * switched-off account, a non-tenant or an account without a store gets
 * "noAccess", whatever was true when the link was made.
 */
export async function botTenant(tgId: bigint): Promise<BotTenantResult> {
  const r = await prisma.$queryRaw<{ u: string | null }[]>`SELECT telegram_user_of(${tgId}::bigint) AS u`;
  const userId = r[0]?.u;
  if (!userId) return { ok: false, error: "notLinked" };
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, disabledAt: true } });
  if (!user || user.disabledAt || user.role !== "tenant") return { ok: false, error: "noAccess" };

  const memberships = await withDbContext({ userId, storeIds: [], isMallStaff: false }, (tx) =>
    tx.storeMember.findMany({ where: { userId }, select: { storeId: true }, orderBy: { storeId: "asc" } }),
  );
  const storeId = memberships[0]?.storeId; // one account, one store (#57)
  if (!storeId) return { ok: false, error: "noAccess" };

  const store = await withDbContext({ userId, storeIds: [storeId], isMallStaff: false }, (tx) =>
    tx.store.findUnique({
      where: { id: storeId },
      select: { slug: true, name: true, unit: true, status: true, completeness: true, phone: true, openingHours: true, permissions: { select: storePermsSelect } },
    }),
  );
  if (!store) return { ok: false, error: "noAccess" };
  const perms: StorePerms = store.permissions ?? DEFAULT_STORE_PERMS;
  const h = store.openingHours as { daily?: { open?: string; close?: string } } | null;
  const promos = perms.canPromote
    ? await listStorePromotions({ userId, storeId, canPromote: true, requiresReview: perms.requiresReview })
    : null;
  return {
    ok: true,
    tenant: {
      store: {
        slug: store.slug,
        name: store.name as LocalizedText,
        unit: store.unit,
        status: storeStatus(store.status),
        completeness: store.completeness,
        phone: store.phone,
        hours: h?.daily?.open && h.daily.close ? { open: h.daily.open, close: h.daily.close } : null,
      },
      perms: { canEditInfo: perms.canEditInfo, canEditCatalog: perms.canEditCatalog, canPromote: perms.canPromote, canPromoCode: perms.canPromoCode },
      promotions:
        promos?.slice(0, 10).map((p) => ({ id: p.id, title: p.title, status: p.status, startsAt: p.startsAt.toISOString(), endsAt: p.endsAt.toISOString() })) ?? null,
    },
  };
}
