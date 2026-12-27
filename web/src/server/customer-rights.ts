import "server-only";
// What a customer may do with their own data (1.1.0; F43, #94, S16):
//   * show a one-time code at a till, so the sale lands in their history;
//   * see every purchase, online and at a till, on the site and in the bot;
//   * erase their personal data.
import { createHash, createHmac, randomBytes, randomInt } from "node:crypto";
import type { LocalizedText } from "@/lib/catalog";
import { customerSecret, type SiteCustomer } from "./customer-auth";
import { prisma, withDbContext } from "./db";
import { removeReturnPhoto } from "./media";

const asCustomer = (id: string) => ({ userId: null, storeIds: [], isMallStaff: false, customerId: id });
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** 8 digits, 5 minutes, one use. HMAC, not a plain hash: 10^8 values could be tried offline. */
export const TILL_CODE = /^\d{8}$/;
export const tillCodeHash = (code: string) => createHmac("sha256", customerSecret("till")).update(code).digest("hex");

export async function newTillCode(c: SiteCustomer): Promise<{ code: string; expiresAt: Date }> {
  for (let attempt = 0; ; attempt++) {
    const code = String(randomInt(0, 100_000_000)).padStart(8, "0");
    try {
      const [r] = await withDbContext(asCustomer(c.id), (tx) => tx.$queryRaw<{ until: Date }[]>`SELECT customer_till_code_new(${tillCodeHash(code)}) AS until`);
      return { code, expiresAt: r.until };
    } catch (e) {
      // Somebody else holds these digits right now: draw again.
      if (attempt >= 4 || !(e instanceof Error && /code_hash|23505/.test(e.message))) throw e;
    }
  }
}

export type Purchase = {
  id: string;
  receipt: string;
  channel: "online" | "till";
  orderNumber: string | null;
  createdAt: Date;
  totalUzs: number;
  refundedUzs: number;
  returnUntil: Date | null;
  /** live = the store has a public page now (a hidden one shows without a link). */
  store: { slug: string; name: LocalizedText; unit: string | null; live: boolean };
  items: { title: string; variantLabel: string | null; qty: number; lineUzs: number; serials: string[]; image: string | null }[];
};

/** The newest purchases of one customer from every store (RLS: their own rows only). */
export async function listPurchases(customerId: string, limit = 100, now = new Date()): Promise<Purchase[]> {
  return withDbContext(asCustomer(customerId), async (tx) => {
    const rows = await tx.sale.findMany({
      where: { customerId },
      orderBy: { createdAt: "desc" },
      take: limit,
      select: {
        id: true,
        seq: true,
        channel: true,
        createdAt: true,
        totalUzs: true,
        storeId: true,
        store: { select: { slug: true, name: true, unit: true, status: true } },
        order: { select: { number: true } },
        items: { select: { title: true, variantLabel: true, qty: true, lineUzs: true, productId: true, serials: { where: { returnedAt: null }, select: { serial: true } } } },
      },
    });
    if (rows.length === 0) return [];
    const back = await tx.return.groupBy({ by: ["saleId"], where: { saleId: { in: rows.map((r) => r.id) }, status: "refunded" }, _sum: { refundUzs: true } });
    // Pictures only of products that are still public; a hidden one shows without.
    const pics = await tx.productImage.findMany({
      where: { productId: { in: [...new Set(rows.flatMap((r) => r.items.map((i) => i.productId)))] } },
      orderBy: { position: "asc" },
      distinct: ["productId"],
      select: { id: true, productId: true, widths: true },
    });
    const days = new Map<string, number>();
    for (const storeId of new Set(rows.map((r) => r.storeId))) {
      const [d] = await tx.$queryRaw<{ days: number }[]>`SELECT return_days(${storeId}::uuid) AS days`;
      days.set(storeId, d.days);
    }
    return rows.map((r) => {
      const until = new Date(r.createdAt.getTime() + (days.get(r.storeId) ?? 0) * 86_400_000);
      return {
        id: r.id,
        receipt: r.seq.toString(),
        channel: r.channel as Purchase["channel"],
        orderNumber: r.order?.number ?? null,
        createdAt: r.createdAt,
        totalUzs: r.totalUzs,
        refundedUzs: back.find((b) => b.saleId === r.id)?._sum.refundUzs ?? 0,
        returnUntil: until > now ? until : null,
        store: { slug: r.store.slug, name: r.store.name as LocalizedText, unit: r.store.unit, live: r.store.status === "published" },
        items: r.items.map(({ productId, serials, ...i }) => {
          const p = pics.find((x) => x.productId === productId);
          return { ...i, serials: serials.map((x) => x.serial), image: p ? `/media/p/${p.id}/${Math.min(...p.widths)}.webp` : null };
        }),
      };
    });
  });
}

// ------------------------------------------------------------------ Telegram

/** A one-time code for t.me/<bot>?start=me-<code>; 15 minutes. */
export async function newCustomerTelegramCode(c: SiteCustomer): Promise<string> {
  const code = randomBytes(18).toString("base64url");
  await withDbContext(asCustomer(c.id), (tx) => tx.$executeRaw`SELECT customer_telegram_code(${sha256(code)})`);
  return code;
}

/** Since when, and which Telegram user: a link made by somebody else is noticed (review 2026-12-24). */
export async function customerTelegramLinked(c: SiteCustomer): Promise<{ at: Date; telegramId: string } | null> {
  const row = await withDbContext(asCustomer(c.id), (tx) => tx.customerTelegram.findUnique({ where: { customerId: c.id }, select: { linkedAt: true, telegramId: true } }));
  return row?.linkedAt && row.telegramId ? { at: row.linkedAt, telegramId: row.telegramId.toString() } : null;
}

export async function unlinkCustomerTelegram(c: SiteCustomer): Promise<void> {
  await withDbContext(asCustomer(c.id), (tx) => tx.customerTelegram.deleteMany({ where: { customerId: c.id } }));
}

export async function claimCustomerTelegram(raw: unknown, tg: bigint): Promise<boolean> {
  if (typeof raw !== "string" || !/^[A-Za-z0-9_-]{24}$/.test(raw)) return false;
  const [r] = await prisma.$queryRaw<{ ok: boolean }[]>`SELECT customer_telegram_claim(${sha256(raw)}, ${tg}::bigint) AS ok`;
  return r?.ok === true;
}

export async function unlinkCustomerTelegramUser(tg: bigint): Promise<boolean> {
  const [r] = await prisma.$queryRaw<{ ok: boolean }[]>`SELECT customer_telegram_unlink(${tg}::bigint) AS ok`;
  return r?.ok === true;
}

/** The bot's purchase list (5: one Telegram message); null when this Telegram user is not linked to a customer. */
export async function purchasesForTelegram(tg: bigint): Promise<Purchase[] | null> {
  const [r] = await prisma.$queryRaw<{ id: string | null }[]>`SELECT customer_of_telegram(${tg}::bigint) AS id`;
  return r?.id ? listPurchases(r.id, 5) : null;
}

// ------------------------------------------------------------------ erasure

/** Phone, name, addresses, words in returns and reviews, photos, sessions. Sales stay, without a person. */
export async function eraseCustomer(c: SiteCustomer, last4: unknown): Promise<{ ok: true } | { ok: false; error: "phone4" | "openOrder" }> {
  if (last4 !== c.phone.slice(-4)) return { ok: false, error: "phone4" };
  let photos: string[];
  try {
    const [r] = await withDbContext(asCustomer(c.id), (tx) => tx.$queryRaw<{ photos: string[] }[]>`SELECT customer_erase()::text[] AS photos`);
    photos = r.photos;
  } catch (e) {
    if (e instanceof Error && /an order or a return is open/.test(e.message)) return { ok: false, error: "openOrder" };
    throw e;
  }
  for (const id of photos) await removeReturnPhoto(id);
  return { ok: true };
}
