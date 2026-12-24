import "server-only";
// The mall's own settings (1.1.0; #37). Superadmin only, with a fresh 2FA code:
// the SMS limits decide how much an attacker can make the mall pay.
import type { FieldErrors } from "@/lib/catalog";
import { canManageStaff } from "@/lib/permissions";
import type { Actor } from "./catalog";
import { withDbContext } from "./db";

export const SMS_LIMITS = { otpPerPhone: [1, 20], otpPerIp: [0, 10_000], otpSite: [0, 100_000] } as const;
export type SmsLimits = Record<keyof typeof SMS_LIMITS, number>;
const select = { otpPerPhone: true, otpPerIp: true, otpSite: true } as const;
const ctx = (a: Actor) => ({ userId: a.userId, storeIds: [], isMallStaff: true });

/** The limits and how many codes went out in the last hour and 24 hours. */
export async function getSmsSettings(a: Actor): Promise<{ limits: SmsLimits; lastHour: number; lastDay: number } | null> {
  if (!canManageStaff(a.access)) return null;
  return withDbContext(ctx(a), async (tx) => {
    const limits = await tx.mallSettings.findUniqueOrThrow({ where: { id: 1 }, select });
    const since = (h: number) => tx.customerOtp.count({ where: { createdAt: { gte: new Date(Date.now() - h * 3_600_000) } } });
    return { limits, lastHour: await since(1), lastDay: await since(24) };
  });
}

export async function saveSmsLimits(a: Actor, raw: Record<string, unknown>): Promise<{ ok: true } | { ok: false; errors: FieldErrors }> {
  if (!canManageStaff(a.access)) return { ok: false, errors: { _form: "forbidden" } };
  const errors: FieldErrors = {};
  const value = {} as SmsLimits;
  for (const [key, [min, max]] of Object.entries(SMS_LIMITS) as [keyof SmsLimits, readonly [number, number]][]) {
    const text = typeof raw[key] === "string" ? raw[key].trim() : "";
    const n = /^\d{1,6}$/.test(text) ? Number(text) : -1;
    if (n < min || n > max) errors[key] = "invalid";
    value[key] = n;
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  return withDbContext(ctx(a), async (tx) => {
    const before = await tx.mallSettings.findUniqueOrThrow({ where: { id: 1 }, select });
    await tx.mallSettings.update({ where: { id: 1 }, data: { ...value, updatedBy: a.userId, updatedAt: new Date() } });
    await tx.auditLog.createMany({ data: [{ actorId: a.userId, actorKind: "staff", action: "settings.sms", entity: "settings", entityId: "sms", before, after: value }] });
    return { ok: true } as const;
  });
}
