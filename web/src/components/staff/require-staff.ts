import "server-only";
import { redirect } from "next/navigation";
import type { StaffArea } from "@/lib/areas";
import type { Locale } from "@/lib/routing";
import { getStaffSession, type StaffSession } from "@/server/auth";

/**
 * Server-side gate for every staff page. No session (or a revoked one, or a role
 * that no longer fits this area) -> login. Admin staff without 2FA -> /security.
 */
export async function requireStaff(
  area: StaffArea,
  locale: Locale,
  options: { allowWithoutTwoFactor?: boolean } = {},
): Promise<StaffSession> {
  const session = await getStaffSession(area);
  if (!session) redirect(`/${locale}/login`);
  if (session.mustSetUpTwoFactor && !options.allowWithoutTwoFactor) redirect(`/${locale}/security`);
  return session;
}
