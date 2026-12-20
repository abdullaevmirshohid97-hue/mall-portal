import "server-only";
import { headers } from "next/headers";
import { prisma } from "./db";
import { createAuth, type StaffAuth } from "./auth-options";
import { isRoleAllowed, TWO_FACTOR_REQUIRED, type StaffArea } from "@/lib/areas";
import { NO_ACCESS, accessFor, type Access } from "@/lib/permissions";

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
      ipHeader: process.env.AUTH_IP_HEADER || undefined,
    }),
    cabinet: createAuth("cabinet", prisma, {
      secret: requireEnv("BETTER_AUTH_SECRET"),
      origin: requireEnv("CABINET_ORIGIN"),
      ipHeader: process.env.AUTH_IP_HEADER || undefined,
    }),
  };
  return instances[area];
}

export type StaffSession = {
  userId: string;
  name: string;
  email: string;
  /** Account kind: superadmin, staff or tenant. */
  role: string;
  /** What this person may do in the admin panel, from their role row read now (F48). */
  access: Access;
  /** The role's name { uz, cy, ru } for a staff member; null for the superadmin and tenants. */
  roleName: Record<string, string> | null;
  twoFactorEnabled: boolean;
  /** True when this area demands 2FA and the user has not turned it on yet. */
  mustSetUpTwoFactor: boolean;
};

/**
 * The real check, run on the server for every page and action (S19):
 * the session exists in the DB, belongs to this area, and the user's CURRENT
 * role (read now, not from the cookie) is allowed here. Returns null otherwise.
 * Deny by default: admin staff without 2FA get null too, unless the caller is the
 * 2FA setup page itself and passes allowWithoutTwoFactor.
 */
export async function getStaffSession(
  area: StaffArea,
  options: { allowWithoutTwoFactor?: boolean } = {},
): Promise<StaffSession | null> {
  const result = await getAuth(area).api.getSession({ headers: await headers() });
  if (!result) return null;
  const { session, user } = result;
  if (session.area !== area || !isRoleAllowed(area, user.role)) return null;
  const twoFactorEnabled = Boolean(user.twoFactorEnabled);
  const mustSetUpTwoFactor = TWO_FACTOR_REQUIRED[area] && !twoFactorEnabled;
  if (mustSetUpTwoFactor && !options.allowWithoutTwoFactor) return null;
  const role = String(user.role);
  // The role row is read on every request (no cache), so an edited role applies at once.
  const roleRow =
    role === "staff" && typeof user.roleId === "string"
      ? await prisma.role.findUnique({ where: { id: user.roleId }, select: { name: true, sections: true } })
      : null;
  const access = area === "admin" ? accessFor(role, roleRow?.sections) : NO_ACCESS;
  return {
    userId: user.id,
    name: user.name,
    email: user.email,
    role,
    access,
    roleName: roleRow ? (roleRow.name as Record<string, string>) : null,
    twoFactorEnabled,
    mustSetUpTwoFactor,
  };
}
