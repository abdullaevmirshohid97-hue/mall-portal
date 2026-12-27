import "server-only";
// Site customers sign in with a phone number and a one-time SMS code (Stage 10;
// F32, #37, S29). Only HMACs of codes and SHA-256 hashes of session tokens are
// stored. Limits against SMS pumping: per phone, per IP and for the whole site.
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { OTP_MAX_ATTEMPTS, OTP_TTL_MIN, SESSION_DAYS, normalizePhone, otpHash } from "@/lib/orders";
import { prisma, withDbContext } from "./db";
import { clientIp } from "./rate-limit";
import { sendSms } from "./sms";

export const SITE_COOKIE = "__Host-site_session";

/** Per-purpose key from the one app secret (like areaSecret for staff). */
export function customerSecret(purpose: "otp" | "pickup" | "till" | "promo"): string {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
  return createHmac("sha256", secret).update(`poytaxt-customer:${purpose}`).digest("base64url");
}

const tokenHash = (token: string) => createHash("sha256").update(token).digest("base64url");

// The numbers are the superadmin's (mall_settings); the windows are fixed.
const PHONE_MINUTES = 10;
const HOUR = 60;
/** Codes one number may get in 24 hours: nobody is flooded all day (review 2026-12-24). */
const PER_PHONE_DAY = 10;
const RESEND_SECONDS = 60;

export type OtpRequest = { ok: true; phone: string } | { ok: false; error: "phone" | "tooSoon" | "tooMany" | "busy" | "smsUnavailable" };

export async function requestOtp(rawPhone: unknown, ip: string, locale: string): Promise<OtpRequest> {
  const phone = normalizePhone(rawPhone);
  if (!phone) return { ok: false, error: "phone" };
  const now = Date.now();
  const since = (m: number) => new Date(now - m * 60_000);
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  // Check the limits and write the row under one lock per phone, so N parallel
  // requests (from N addresses) cannot all pass "60 s / 3 per phone" (S18 review).
  const row = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`otp:${phone}`}, 0))::text`;
    const limit = await tx.mallSettings.findUniqueOrThrow({ where: { id: 1 }, select: { otpPerPhone: true, otpPerIp: true, otpSite: true } });
    const last = await tx.customerOtp.findFirst({ where: { phone }, orderBy: { createdAt: "desc" }, select: { createdAt: true } });
    if (last && now - last.createdAt.getTime() < RESEND_SECONDS * 1000) return "tooSoon" as const;
    const byPhone = await tx.customerOtp.count({ where: { phone, createdAt: { gte: since(PHONE_MINUTES) } } });
    const byIp = await tx.customerOtp.count({ where: { ip, createdAt: { gte: since(HOUR) } } });
    const byPhoneDay = await tx.customerOtp.count({ where: { phone, createdAt: { gte: since(24 * HOUR) } } });
    if (byPhone >= limit.otpPerPhone || byPhoneDay >= PER_PHONE_DAY || (limit.otpPerIp > 0 && byIp >= limit.otpPerIp)) return "tooMany" as const;
    if (limit.otpSite > 0 && (await tx.customerOtp.count({ where: { createdAt: { gte: since(HOUR) } } })) >= limit.otpSite) return "busy" as const;
    return tx.customerOtp.create({
      data: { phone, codeHash: otpHash(customerSecret("otp"), phone, code), expiresAt: new Date(now + OTP_TTL_MIN * 60_000), ip },
      select: { id: true },
    });
  });
  if (typeof row === "string") return { ok: false, error: row };
  const text = locale === "ru" ? `POYTAXT: код для входа ${code}. Никому не сообщайте.` : `POYTAXT: kirish kodi ${code}. Hech kimga aytmang.`;
  const sent = await sendSms(phone, text);
  // "unknown" (the provider was slow) keeps the row: the code may still arrive and must work.
  if (sent === "refused" || sent === "unavailable") {
    // The code never left: do not count it against the person.
    await prisma.customerOtp.delete({ where: { id: row.id } });
    return { ok: false, error: "smsUnavailable" };
  }
  return { ok: true, phone };
}

export type OtpVerify = { ok: true; customerId: string } | { ok: false; error: "phone" | "badCode" | "expired" | "tooMany" | "disabled" };

/** Checks the newest open code for the phone; 5 wrong tries close it. */
export async function verifyOtp(rawPhone: unknown, rawCode: unknown, ip: string, userAgent: string): Promise<OtpVerify & { token?: string }> {
  const phone = normalizePhone(rawPhone);
  if (!phone) return { ok: false, error: "phone" };
  const code = typeof rawCode === "string" ? rawCode.replace(/\D/g, "") : "";
  const otp = await prisma.customerOtp.findFirst({ where: { phone, consumedAt: null }, orderBy: { createdAt: "desc" } });
  if (!otp || otp.expiresAt.getTime() < Date.now()) return { ok: false, error: "expired" };
  if (otp.attempts >= OTP_MAX_ATTEMPTS) return { ok: false, error: "tooMany" };
  // Count the try first (atomically, with the limit in the WHERE), then compare.
  const counted = await prisma.customerOtp.updateMany({ where: { id: otp.id, consumedAt: null, attempts: { lt: OTP_MAX_ATTEMPTS } }, data: { attempts: { increment: 1 } } });
  if (counted.count === 0) return { ok: false, error: "tooMany" };
  const want = Buffer.from(otp.codeHash);
  const got = Buffer.from(otpHash(customerSecret("otp"), phone, code));
  if (code.length !== 6 || want.length !== got.length || !timingSafeEqual(want, got)) return { ok: false, error: "badCode" };
  // One use: only the request that flips consumed_at goes on.
  const used = await prisma.customerOtp.updateMany({ where: { id: otp.id, consumedAt: null }, data: { consumedAt: new Date() } });
  if (used.count === 0) return { ok: false, error: "expired" };
  const [{ id }] = await prisma.$queryRaw<{ id: string | null }[]>`SELECT customer_sign_in(${phone}) AS id`;
  if (!id) return { ok: false, error: "disabled" };
  const token = randomBytes(32).toString("base64url");
  await prisma.customerSession.create({
    data: { customerId: id, tokenHash: tokenHash(token), expiresAt: new Date(Date.now() + SESSION_DAYS * 86_400_000), ip, userAgent: userAgent.slice(0, 300) },
  });
  return { ok: true, customerId: id, token };
}

export async function setSiteCookie(token: string) {
  (await cookies()).set(SITE_COOKIE, token, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: SESSION_DAYS * 86_400 });
}

export type SiteCustomer = { id: string; phone: string; name: string | null };

/** The signed-in customer of this request, or null. Never trusts anything but the cookie. */
export async function getCustomer(): Promise<SiteCustomer | null> {
  const token = (await cookies()).get(SITE_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const s = await prisma.customerSession.findUnique({ where: { tokenHash: tokenHash(token) }, select: { customerId: true, expiresAt: true } });
  if (!s || s.expiresAt.getTime() < Date.now()) return null;
  return withDbContext({ userId: null, storeIds: [], isMallStaff: false, customerId: s.customerId }, (tx) =>
    tx.customer.findFirst({ where: { id: s.customerId, disabledAt: null }, select: { id: true, phone: true, name: true } }),
  );
}

export async function signOutCustomer() {
  const jar = await cookies();
  const token = jar.get(SITE_COOKIE)?.value;
  if (token) await prisma.customerSession.deleteMany({ where: { tokenHash: tokenHash(token) } });
  jar.delete(SITE_COOKIE);
}

export async function requestIp(): Promise<{ ip: string; userAgent: string }> {
  const h = await headers();
  return { ip: clientIp(h), userAgent: h.get("user-agent") ?? "" };
}

/** Part of the 5-minute timer: old codes (phone, address) and expired sessions are not kept. */
export async function pruneCustomerAuth(now = new Date()): Promise<number> {
  // Two days: the limits above look back 24 hours.
  const otps = await prisma.customerOtp.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - 2 * 86_400_000) } } });
  const sessions = await prisma.customerSession.deleteMany({ where: { expiresAt: { lt: now } } });
  return otps.count + sessions.count;
}
