import "server-only";
// 2FA re-confirmation ("step-up") for dangerous actions (F31, S12): adding,
// activating or revoking a payment key needs a fresh 6-digit code from the
// person's authenticator app, even inside a valid session. A stolen session
// cookie alone cannot change where a store's money goes.
//
// The TOTP secret is the one Better Auth stored at 2FA setup (encrypted with the
// area's key); we decrypt it the same way Better Auth does and check the code.
// A code is accepted once (no replay inside its 30 s window) and guesses are
// limited to 5 a minute per person.

import { symmetricDecrypt } from "better-auth/crypto";
import { createOTP } from "@better-auth/utils/otp";
import type { StaffArea } from "@/lib/areas";
import { areaSecret } from "./auth-options";
import { prisma } from "./db";
import { takeToken } from "./rate-limit";

export type StepUpResult = "ok" | "noTwoFactor" | "badCode" | "tooMany";

const used = new Map<string, number>();
const CODE = /^\d{6}$/;

export async function verifyStepUp(area: StaffArea, userId: string, code: unknown): Promise<StepUpResult> {
  if (!takeToken(`step-up:${area}:${userId}`, 5, 60_000)) return "tooMany";
  const row = await prisma.twoFactor.findFirst({ where: { userId, verified: true }, select: { secret: true } });
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { twoFactorEnabled: true } });
  if (!row || !user?.twoFactorEnabled) return "noTwoFactor";
  if (typeof code !== "string" || !CODE.test(code.trim())) return "badCode";
  const c = code.trim();
  const now = Date.now();
  for (const [k, until] of used) if (until < now) used.delete(k);
  const replayKey = `${area}:${userId}:${c}`;
  if (used.has(replayKey)) return "badCode";

  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
  let decrypted = await symmetricDecrypt({ key: areaSecret(secret, area), data: row.secret });
  // Better Auth stores imported secrets as "base32:<secret>"; ours are generated (never with ":").
  if (decrypted.startsWith("base32:")) throw new Error("step-up: imported TOTP secrets are not supported");
  const valid = await createOTP(decrypted, { period: 30, digits: 6 }).verify(c);
  decrypted = "";
  if (!valid) return "badCode";
  used.set(replayKey, now + 90_000);
  return "ok";
}
