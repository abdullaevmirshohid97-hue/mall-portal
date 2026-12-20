// QR point rules (Stage 4 C-D; PRD F15a, F19). Pure: shared by the service, the
// /q/<code> route, the admin page and tests.
import { z } from "zod";
import { localized, zodErrors, type FieldErrors, type LocalizedText } from "./catalog";
import { tashkentDay } from "./promotions";

export const QR_TARGETS = ["site", "bot", "choice"] as const;
export type QrTarget = (typeof QR_TARGETS)[number];
export const QR_CHANNELS = ["site", "bot"] as const;
export type QrChannel = (typeof QR_CHANNELS)[number];

/** Same rule as the qr_points_code_format CHECK: 3-32 chars, a-z 0-9 and inner "-". */
export const QR_CODE_FORMAT = /^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/;
/** The start point a QR link may set on the map: zone types that stand for "here". */
export const QR_ZONE_TYPES = ["qr", "entrance"] as const;

/** " Kirish-A " -> "kirish-a". */
export function normalizeQrCode(raw: unknown): string {
  return typeof raw === "string" ? raw.normalize("NFKC").trim().toLowerCase() : "";
}

/** Letters a person cannot mix up when typing from a photo (no 0/o, 1/l/i). */
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

/** A random 6-character code for a new sticker; `random` is injectable for tests. */
export function randomQrCode(random: () => number = Math.random): string {
  let out = "";
  for (let i = 0; i < 6; i++) out += ALPHABET[Math.floor(random() * ALPHABET.length) % ALPHABET.length];
  return out;
}

/** "qr-<code>": the ?src= value on the site and the bot's /start payload. */
export function qrSource(code: string): string {
  return `qr-${code}`;
}

/** "qr-kirish-a" -> "kirish-a"; null if it is not a QR source. */
export function codeFromSource(src: unknown): string | null {
  if (typeof src !== "string" || !src.startsWith("qr-")) return null;
  const code = normalizeQrCode(src.slice(3));
  return QR_CODE_FORMAT.test(code) ? code : null;
}

/** Where a site scan lands: the map with "You are here" at the zone (if any). */
export function mapPathFor(locale: string, code: string, zoneKey: string | null): string {
  const q = new URLSearchParams();
  if (zoneKey) q.set("from", zoneKey);
  q.set("src", qrSource(code));
  return `/${locale}/map?${q.toString()}`;
}

export type QrPointInput = { code: string; zoneKey: string | null; label: LocalizedText; target: QrTarget };

const shape = z.object({
  code: z.string().max(40, "tooLong").optional(),
  zoneKey: z.string().trim().max(80, "invalid").optional(),
  label: localized(80),
  target: z.enum(QR_TARGETS, "invalid").default("site"),
});

/**
 * Validates the admin form. An empty code gets a random one; `zoneKeys` are the
 * qr/entrance zones of the published map (a point may also have no zone).
 */
export function parseQrPointInput(
  raw: unknown,
  zoneKeys: ReadonlySet<string>,
  random?: () => number,
): { ok: true; value: QrPointInput } | { ok: false; errors: FieldErrors } {
  const r = shape.safeParse(raw);
  if (!r.success) return { ok: false, errors: zodErrors(r.error) };
  const v = r.data;
  const errors: FieldErrors = {};
  const code = normalizeQrCode(v.code ?? "") || randomQrCode(random);
  if (!QR_CODE_FORMAT.test(code)) errors.code = "qrCodeFormat";
  const zoneKey = v.zoneKey ? v.zoneKey : null;
  if (zoneKey && !zoneKeys.has(zoneKey)) errors.zoneKey = "invalid";
  if (!v.label.uz) errors["label.uz"] = "required";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { code, zoneKey, label: v.label, target: v.target } };
}

/** The channel a scan counts for, from the point's target and the visitor's pick. */
export function scanChannel(target: QrTarget, pick: unknown): QrChannel | null {
  if (target === "site" || target === "bot") return target;
  return pick === "site" || pick === "bot" ? pick : null;
}

export type DayCount = { day: string; site: number; bot: number };

/**
 * The last `days` Tashkent days ending today, oldest first, with zeros where
 * nothing was scanned. `rows` are per-day counts keyed by "YYYY-MM-DD".
 */
export function dailySeries(rows: readonly DayCount[], days: number, now: Date): DayCount[] {
  const byDay = new Map(rows.map((r) => [r.day, r]));
  const out: DayCount[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const day = tashkentDay(new Date(now.getTime() - i * 86_400_000));
    const r = byDay.get(day);
    out.push({ day, site: r?.site ?? 0, bot: r?.bot ?? 0 });
  }
  return out;
}

/**
 * Link-preview robots (Telegram, WhatsApp, Facebook...) open a shared /q/ link
 * without a person behind it; they must not count as scans.
 */
const PREVIEW_BOT = /bot\b|crawler|spider|preview|facebookexternalhit|whatsapp|slack|discord|skype|curl|wget|python-requests|headless/i;

export function isPreviewBot(userAgent: string | null | undefined): boolean {
  return !userAgent || PREVIEW_BOT.test(userAgent);
}

/** Cookie that marks "this phone already counted this sticker" for SCAN_WINDOW_S. */
export function scanCookieName(pointId: string): string {
  return `qr_${pointId.replace(/-/g, "").slice(0, 12)}`;
}
export const SCAN_WINDOW_S = 10 * 60;
