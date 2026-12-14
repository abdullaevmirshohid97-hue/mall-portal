import "server-only";
import { headers } from "next/headers";
import { prisma } from "./db";
import { createAuth, type StaffAuth } from "./auth-options";
import { isRoleAllowed, TWO_FACTOR_REQUIRED, type StaffArea } from "@/lib/areas";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

let instances: Record<StaffArea, StaffAuth> | undefined;

/** One Better Auth instance per entry point, created on first use. */
export function getAuth(area: StaffArea): StaffAuth {
  instances ??= {
    admin: createAuth("admin", prisma, {
      secret: requireEnv("BETTER_AUTH_SECRET"),
      origin: requireEnv("ADMIN_ORIGIN"),
    }),
    cabinet: createAuth("cabinet", prisma, {
      secret: requireEnv("BETTER_AUTH_SECRET"),
      origin: requireEnv("CABINET_ORIGIN"),
    }),
  };
  return instances[area];
}

export type StaffSession = {
  userId: string;
  name: string;
  email: string;
  role: string;
  twoFactorEnabled: boolean;
  /** True when this area demands 2FA and the user has not turned it on yet. */
  mustSetUpTwoFactor: boolean;
};

/**
 * The real check, run on the server for every page and action (S19):
 * the session exists in the DB, belongs to this area, and the user's CURRENT
 * role (read now, not from the cookie) is allowed here. Returns null otherwise.
 */
export async function getStaffSession(area: StaffArea): Promise<StaffSession | null> {
  const result = await getAuth(area).api.getSession({ headers: await headers() });
  if (!result) return null;
  const { session, user } = result;
  if (session.area !== area || !isRoleAllowed(area, user.role)) return null;
  const twoFactorEnabled = Boolean(user.twoFactorEnabled);
  return {
    userId: user.id,
    name: user.name,
    email: user.email,
    role: String(user.role),
    twoFactorEnabled,
    mustSetUpTwoFactor: TWO_FACTOR_REQUIRED[area] && !twoFactorEnabled,
  };
}
