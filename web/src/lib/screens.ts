// Screen and kiosk rules (Stage 5 A; PRD F34, F35). Pure: shared by the service,
// the pages and tests.
import { z } from "zod";
import { zodErrors, type FieldErrors } from "./catalog";

export const SCREEN_KINDS = ["kiosk", "display"] as const;
export type ScreenKind = (typeof SCREEN_KINDS)[number];
export const ORIENTATIONS = ["portrait", "landscape"] as const;
export type Orientation = (typeof ORIENTATIONS)[number];

/** A pairing code lives 15 minutes: long enough to walk to the screen, short for guessing. */
export const PAIRING_TTL_MS = 15 * 60 * 1000;
/** 8 digits: easy to type on a TV remote or a touch screen; 10^8 tries are out of reach with the rate limit. */
export const PAIRING_CODE = /^\d{8}$/;
/** A screen that has not checked in for 3 minutes is shown as offline (it asks every 60 s). */
export const ONLINE_WINDOW_MS = 3 * 60 * 1000;
/** The device token: 32 random bytes, base64url. */
export const SCREEN_TOKEN = /^[A-Za-z0-9_-]{43}$/;
/** Device cookie. "__Host-": Secure, Path=/, no Domain — never sent to another subdomain. */
export const SCREEN_COOKIE = "__Host-screen";
/** Browsers keep a cookie at most ~400 days; the device's state and playlist polls renew it (server/screen-cookie.ts). */
export const SCREEN_COOKIE_MAX_AGE_S = 400 * 24 * 60 * 60;

/** "1234 5678", "1234-5678" -> "12345678"; anything else -> "". */
export function normalizePairingCode(raw: unknown): string {
  const digits = typeof raw === "string" ? raw.replace(/[\s-]/g, "") : "";
  return PAIRING_CODE.test(digits) ? digits : "";
}

/** "12345678" -> "1234 5678" for showing on the admin page. */
export function formatPairingCode(code: string): string {
  return `${code.slice(0, 4)} ${code.slice(4)}`;
}

/** 8 digits from 8 random bytes (each byte mod 10 has a 6/256 bias: harmless for a 15-minute code). */
export function pairingCodeFrom(bytes: Uint8Array): string {
  if (bytes.length < 8) throw new Error("need 8 bytes");
  return Array.from(bytes.slice(0, 8), (b) => String(b % 10)).join("");
}

export type ScreenInput = { name: string; kind: ScreenKind; orientation: Orientation; zoneKey: string | null };

const shape = z.object({
  name: z.string().trim().max(80, "tooLong"),
  kind: z.enum(SCREEN_KINDS, "invalid"),
  orientation: z.enum(ORIENTATIONS, "invalid").default("portrait"),
  zoneKey: z.string().trim().max(80, "invalid").optional(),
});

/** Validates the admin form; `zoneKeys` are the qr/entrance zones of the published map. */
export function parseScreenInput(raw: unknown, zoneKeys: ReadonlySet<string>): { ok: true; value: ScreenInput } | { ok: false; errors: FieldErrors } {
  const r = shape.safeParse(raw);
  if (!r.success) return { ok: false, errors: zodErrors(r.error) };
  const v = r.data;
  const errors: FieldErrors = {};
  if (!v.name) errors.name = "required";
  // Only a kiosk shows "You are here"; a display has no start point.
  const zoneKey = v.kind === "kiosk" && v.zoneKey ? v.zoneKey : null;
  if (zoneKey && !zoneKeys.has(zoneKey)) errors.zoneKey = "invalid";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { name: v.name, kind: v.kind, orientation: v.orientation, zoneKey } };
}

export type ScreenState = "off" | "unpaired" | "online" | "offline";

/** What the admin list shows for a screen. */
export function screenState(s: { active: boolean; paired: boolean; lastSeenAt: Date | null }, now: Date): ScreenState {
  if (!s.active) return "off";
  if (!s.paired) return "unpaired";
  return s.lastSeenAt && now.getTime() - s.lastSeenAt.getTime() < ONLINE_WINDOW_MS ? "online" : "offline";
}
