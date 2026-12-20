// Ads and playlists for screens (Stage 5 B; PRD F34, F36). Pure: shared by the
// services, the admin forms, the screen player and tests.
import { z } from "zod";
import { zodErrors, type FieldErrors } from "./catalog";
import { ORIENTATIONS, type Orientation } from "./screens";
import { dayStart } from "./promotions";

const DAY_MS = 24 * 60 * 60 * 1000;

export const AD_KINDS = ["image", "video"] as const;
export type AdKind = (typeof AD_KINDS)[number];

/** A screen picture: a phone or camera photo of a poster fits easily. */
export const MAX_AD_IMAGE_BYTES = 20 * 1024 * 1024;
/**
 * A video ad: 30 s of 1080p H.264 is ~20–40 MB. The upload is held in memory
 * once, so the cap also protects the server (the reverse proxy needs the same
 * body limit for /api/admin/ads, see docs/DEPLOY.md).
 */
export const MAX_AD_VIDEO_BYTES = 100 * 1024 * 1024;
/** Pictures are stored as WebP whose long side is at most this (a 1080×1920 screen). */
export const AD_IMAGE_LONG_SIDE = 1920;
/** A picture smaller than this looks blurry on a big screen. */
export const AD_IMAGE_MIN_LONG_SIDE = 720;
export const AD_DURATION = { min: 3, max: 120, default: 10 } as const;
/** A video longer than this is cut (a broken file must not freeze the screen). */
export const MAX_VIDEO_PLAY_S = 300;
export const MAX_PLAYLIST_ITEMS = 60;

export type VideoFormat = "mp4" | "webm";

const MP4_BRANDS = new Set(["isom", "iso2", "iso4", "iso5", "iso6", "mp41", "mp42", "avc1", "dash", "M4V "]);

/**
 * The real container of a video from its first bytes (never the file name or
 * MIME type). MP4: an "ftyp" box with a known brand; WebM: the EBML magic and the
 * "webm" doc type. QuickTime .mov and everything else -> null.
 */
export function sniffVideo(bytes: Uint8Array): VideoFormat | null {
  if (bytes.length < 16) return null;
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (ascii(4, 8) === "ftyp") return MP4_BRANDS.has(ascii(8, 12)) ? "mp4" : null;
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    return ascii(0, Math.min(bytes.length, 64)).includes("webm") ? "webm" : null;
  }
  return null;
}

/** Orientation of a picture from its pixels (a square counts as portrait). */
export function orientationOf(width: number, height: number): Orientation {
  return width > height ? "landscape" : "portrait";
}

const FILE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|mp4|webm)$/;

export function adFileName(id: string, ext: "webp" | VideoFormat): string {
  return `${id.toLowerCase()}.${ext}`;
}

/** "/media/a/<file>" parts -> the file and its content type, or null. */
export function parseAdMediaPath(parts: readonly string[]): { file: string; type: string } | null {
  if (parts.length !== 2 || parts[0] !== "a") return null;
  const m = FILE.exec(parts[1]);
  if (!m) return null;
  return { file: parts[1], type: m[1] === "webp" ? "image/webp" : `video/${m[1]}` };
}

export const adMediaUrl = (file: string) => `/media/a/${file}`;

// ------------------------------------------------------------------ forms

export type AdInput = {
  title: string;
  orientation: Orientation;
  durationS: number;
  storeId: string | null;
  startsAt: Date | null;
  endsAt: Date | null;
};

const adShape = z.object({
  title: z.string().trim().max(120, "tooLong"),
  orientation: z.enum(ORIENTATIONS, "invalid"),
  durationS: z.coerce.number("invalid").int("invalid"),
  storeId: z.union([z.literal(""), z.uuid("invalid")]).default(""),
  from: z.string().trim().max(10, "invalid").default(""),
  to: z.string().trim().max(10, "invalid").default(""),
});

/**
 * Validates the ad form. Dates are whole Tashkent days and both are optional:
 * no "from" = from now, no "to" = until switched off.
 */
export function parseAdInput(raw: unknown): { ok: true; value: AdInput } | { ok: false; errors: FieldErrors } {
  const r = adShape.safeParse(raw);
  if (!r.success) return { ok: false, errors: zodErrors(r.error) };
  const v = r.data;
  const errors: FieldErrors = {};
  if (!v.title) errors.title = "required";
  if (v.durationS < AD_DURATION.min || v.durationS > AD_DURATION.max) errors.durationS = "durationRange";
  const startsAt = v.from ? dayStart(v.from) : null;
  const lastDay = v.to ? dayStart(v.to) : null;
  if (v.from && !startsAt) errors.from = "dateInvalid";
  if (v.to && !lastDay) errors.to = "dateInvalid";
  if (startsAt && lastDay && lastDay < startsAt) errors.to = "dateOrder";
  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      title: v.title,
      orientation: v.orientation,
      durationS: v.durationS,
      storeId: v.storeId || null,
      startsAt,
      endsAt: lastDay ? new Date(lastDay.getTime() + DAY_MS) : null,
    },
  };
}

// ------------------------------------------------------- playlist templates

/** Week days as bits: bit 0 = Monday … bit 6 = Sunday. */
export const ALL_DAYS = 127;
export const WEEK_DAYS = [0, 1, 2, 3, 4, 5, 6] as const;
/** Tashkent is UTC+5 all year (no daylight saving since 1992). */
export const MALL_UTC_OFFSET_MIN = 5 * 60;
export const DEFAULT_BACKGROUND = "#000000";

/** One place in the play order (Stage 5 B2; F49). */
export type PlaylistSlot = {
  adId: string;
  /** Seconds for a picture here; null = the ad's own. */
  durationS: number | null;
  /** Time-of-day window in Tashkent minutes; both null = all day. */
  fromMin: number | null;
  toMin: number | null;
  days: number;
};

export type PlaylistInput = { name: string; slots: PlaylistSlot[]; background: string; backgroundAdId: string | null };

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** "08:30" -> 510; anything else -> null. */
export function parseTime(value: string): number | null {
  const m = TIME.exec(value);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** 510 -> "08:30". */
export function timeText(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

const slotShape = z.object({
  adId: z.uuid("invalid"),
  durationS: z.union([z.number("invalid").int("invalid"), z.null()]).default(null),
  from: z.string().max(5, "invalid").default(""),
  to: z.string().max(5, "invalid").default(""),
  days: z.number("invalid").int("invalid").default(ALL_DAYS),
});

const playlistShape = z.object({
  name: z.string().trim().max(80, "tooLong"),
  /** Shorthand used by tests and old callers: ads with default settings. */
  adIds: z.array(z.uuid("invalid")).max(MAX_PLAYLIST_ITEMS, "tooLong").optional(),
  slots: z.array(z.unknown()).max(MAX_PLAYLIST_ITEMS, "tooLong").optional(),
  background: z.string().trim().toLowerCase().default(DEFAULT_BACKGROUND),
  backgroundAdId: z.union([z.literal(""), z.null(), z.uuid("invalid")]).default(null),
});

/**
 * Name, the slots in play order (an ad may repeat) and the background. A slot
 * error is reported as "slots.<index>" so the editor can point at the row.
 */
export function parsePlaylistInput(raw: unknown): { ok: true; value: PlaylistInput } | { ok: false; errors: FieldErrors } {
  const r = playlistShape.safeParse(raw);
  if (!r.success) return { ok: false, errors: zodErrors(r.error) };
  const v = r.data;
  const errors: FieldErrors = {};
  if (!v.name) errors.name = "required";
  if (!/^#[0-9a-f]{6}$/.test(v.background)) errors.background = "colorInvalid";
  const slots: PlaylistSlot[] = [];
  const rawSlots: unknown[] = v.slots ?? (v.adIds ?? []).map((adId) => ({ adId }));
  rawSlots.forEach((rawSlot, i) => {
    const s = slotShape.safeParse(rawSlot);
    if (!s.success) {
      errors[`slots.${i}`] ??= Object.values(zodErrors(s.error))[0] ?? "invalid";
      return;
    }
    const { adId, durationS, from, to, days } = s.data;
    const fromMin = from ? parseTime(from) : null;
    const toMin = to ? parseTime(to) : null;
    let error: string | null = null;
    if (durationS !== null && (durationS < AD_DURATION.min || durationS > AD_DURATION.max)) error = "durationRange";
    else if ((from && fromMin === null) || (to && toMin === null)) error = "timeInvalid";
    else if ((fromMin === null) !== (toMin === null)) error = "timeBoth";
    else if (fromMin !== null && fromMin === toMin) error = "timeSame";
    else if (days < 1 || days > ALL_DAYS) error = "daysNone";
    if (error) errors[`slots.${i}`] = error;
    else slots.push({ adId: adId.toLowerCase(), durationS, fromMin, toMin, days });
  });
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { name: v.name, slots, background: v.background, backgroundAdId: v.backgroundAdId ? v.backgroundAdId.toLowerCase() : null } };
}

/** Minute of the day and week day (0 = Monday) in Tashkent. */
export function mallClock(now: Date): { minute: number; day: number } {
  const local = new Date(now.getTime() + MALL_UTC_OFFSET_MIN * 60_000);
  return { minute: local.getUTCHours() * 60 + local.getUTCMinutes(), day: (local.getUTCDay() + 6) % 7 };
}

type Window = { fromMin: number | null; toMin: number | null; days: number };

/**
 * Whether a slot may play at `now`. A window that runs past midnight
 * (22:00–02:00) belongs to the day it starts: Friday's ticked box covers
 * Friday 22:00 to Saturday 02:00.
 */
export function inWindow(w: Window, now: Date): boolean {
  const { minute, day } = mallClock(now);
  const on = (d: number) => (w.days & (1 << d)) !== 0;
  if (w.fromMin === null || w.toMin === null) return on(day);
  if (w.fromMin < w.toMin) return on(day) && minute >= w.fromMin && minute < w.toMin;
  if (minute >= w.fromMin) return on(day);
  return minute < w.toMin && on((day + 6) % 7);
}

// ------------------------------------------------------------- schedule

export type AdPhase = "off" | "scheduled" | "running" | "ended";

type Timed = { active: boolean; startsAt: Date | null; endsAt: Date | null };

export function adPhase(ad: Timed, now: Date): AdPhase {
  if (!ad.active) return "off";
  if (ad.startsAt && now < ad.startsAt) return "scheduled";
  if (ad.endsAt && now >= ad.endsAt) return "ended";
  return "running";
}

// ----------------------------------------------------------------- player

/** What a screen downloads: the playlist in order, only the ads for its orientation. */
export type FeedItem = {
  /** The playlist slot (an ad that repeats has one id per slot). */
  key: string;
  adId: string;
  kind: AdKind;
  url: string;
  /** Seconds for a picture (the slot's own, else the ad's). */
  durationS: number;
  /** The slot's time-of-day window and days (checked on the device). */
  fromMin: number | null;
  toMin: number | null;
  days: number;
  /** ISO times; the player re-checks them, so an ad ends on time even offline. */
  startsAt: string | null;
  endsAt: string | null;
  caption: { store: string; unit: string | null; floor: string | null } | null;
};
export type Backdrop = { kind: AdKind; url: string };
/** Hours the screens are dark (#78: "kechasi ekran o'chadi"), Tashkent minutes. */
export type SleepWindow = { fromMin: number; toMin: number };
export type Feed = {
  version: string;
  items: FeedItem[];
  /** "#rrggbb" behind ads that do not fill the screen. */
  background: string;
  /** A picture or video shown full-screen behind the ads. */
  backdrop: Backdrop | null;
  /** Night hours with a dark screen (checked on the device), or null. */
  sleep: SleepWindow | null;
};

/** Whether an item may play at `now`: its ad's dates and the slot's window. */
export function isPlayable(i: FeedItem, now: Date): boolean {
  const t = now.getTime();
  return (!i.startsAt || Date.parse(i.startsAt) <= t) && (!i.endsAt || t < Date.parse(i.endsAt)) && inWindow(i, now);
}

/** The items to play at `now` (checked again on the device). */
export function playable(items: readonly FeedItem[], now: Date): FeedItem[] {
  return items.filter((i) => isPlayable(i, now));
}

// ------------------------------------------------------- night and theme

/**
 * SCREEN_SLEEP_HOURS: "23:00-08:00" (the default, ASSUMPTION until the mall's
 * hours are confirmed, OPEN_QUESTIONS #85), or "off" for screens that never sleep.
 */
export function parseSleepHours(raw: string | undefined): SleepWindow | null {
  const value = (raw ?? "").trim() || "23:00-08:00";
  if (value === "off") return null;
  const [from, to] = value.split("-").map((v) => parseTime(v.trim()));
  if (from === null || to === null || from === undefined || to === undefined || from === to) return { fromMin: 23 * 60, toMin: 8 * 60 };
  return { fromMin: from, toMin: to };
}

/** Whether the screens are dark at `now` (every day; the window may pass midnight). */
export function isAsleep(w: SleepWindow | null, now: Date): boolean {
  if (!w) return false;
  const { minute } = mallClock(now);
  return w.fromMin < w.toMin ? minute >= w.fromMin && minute < w.toMin : minute >= w.fromMin || minute < w.toMin;
}

/**
 * The screens' day/night theme on the Tashkent clock (night 18:00–05:59, the
 * same hours as the site's automatic theme in lib/theme.ts). A screen ignores
 * the device's own dark mode and time zone.
 */
export function screenTheme(now: Date): "day" | "night" {
  const hour = Math.floor(mallClock(now).minute / 60);
  return hour >= 18 || hour < 6 ? "night" : "day";
}
