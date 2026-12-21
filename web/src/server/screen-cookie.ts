// The paired device's cookie (Stage 5 A). Set at pairing and renewed on the
// device's regular polls (state, playlist), so a screen that stays paired is
// never logged out by the browser's ~400-day cookie limit.
import "server-only";
import { cookies } from "next/headers";
import { SCREEN_COOKIE, SCREEN_COOKIE_MAX_AGE_S } from "@/lib/screens";

export const SCREEN_COOKIE_OPTIONS = { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: SCREEN_COOKIE_MAX_AGE_S } as const;

/** Sets or renews the device cookie. Only from a route handler or a server action. */
export async function setScreenCookie(token: string): Promise<void> {
  (await cookies()).set(SCREEN_COOKIE, token, SCREEN_COOKIE_OPTIONS);
}
