// Which staff role may sign in to which entry point (F32, ARCHITECTURE 1.1).
// Pure functions only: shared by the proxy, the auth config and tests.
import type { Area } from "./routing";

// "screen" (ekran.) is a device area: no people sign in there (Stage 5, server/screens.ts).
export type StaffArea = Exclude<Area, "site" | "screen">;
/** The account kind in users.role; a "staff" member's rights come from their role row (F48). */
export type StaffRole = "superadmin" | "staff" | "tenant";

export const STAFF_AREAS: readonly StaffArea[] = ["admin", "cabinet"];

export const AREA_ROLES: Record<StaffArea, readonly StaffRole[]> = {
  admin: ["superadmin", "staff"],
  cabinet: ["tenant"],
};

/** Mall staff must turn on 2FA before they can use the admin panel (S3). */
export const TWO_FACTOR_REQUIRED: Record<StaffArea, boolean> = {
  admin: true,
  cabinet: false,
};

export function isStaffArea(area: Area): area is StaffArea {
  return area === "admin" || area === "cabinet";
}

export function isRoleAllowed(area: StaffArea, role: unknown): boolean {
  return typeof role === "string" && (AREA_ROLES[area] as readonly string[]).includes(role);
}

/**
 * Cookie names per area. "__Host-" makes the browser refuse the cookie unless it is
 * Secure, Path=/ and has no Domain, so it can never leak to another subdomain.
 * Session: __Host-admin_session / __Host-cabinet_session (ARCHITECTURE 5.0.1).
 * Other auth cookies: __Host-admin.two_factor, __Host-admin.session_data, ...
 */
export function authCookiePrefix(area: StaffArea): string {
  return `__Host-${area}`;
}

export function sessionCookieName(area: StaffArea): string {
  return `__Host-${area}_session`;
}

/** Pages that work without a session on a staff host (after the locale segment). */
// "invite": the page an invitation link opens (E3); it changes nothing by itself.
const PUBLIC_STAFF_PATHS = new Set(["login", "invite"]);

/**
 * Optimistic check for the proxy: a staff page without a session cookie goes to login.
 * It only looks at the cookie's presence; the page checks the session for real.
 * pathname is the public path, e.g. "/uz/stores".
 */
export function needsLogin(area: Area, pathname: string, hasSessionCookie: boolean): boolean {
  if (!isStaffArea(area) || hasSessionCookie) return false;
  const first = pathname.split("/")[2] ?? "";
  return !PUBLIC_STAFF_PATHS.has(first);
}
