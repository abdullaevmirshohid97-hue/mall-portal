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

export type PlaylistInput = { name: string; adIds: string[] };

const playlistShape = z.object({
  name: z.string().trim().max(80, "tooLong"),
  adIds: z.array(z.uuid("invalid")).max(MAX_PLAYLIST_ITEMS, "tooLong").default([]),
});

/** Name and the ads in play order (an ad may repeat). */
export function parsePlaylistInput(raw: unknown): { ok: true; value: PlaylistInput } | { ok: false; errors: FieldErrors } {
  const r = playlistShape.safeParse(raw);
  if (!r.success) return { ok: false, errors: zodErrors(r.error) };
  if (!r.data.name) return { ok: false, errors: { name: "required" } };
  return { ok: true, value: { name: r.data.name, adIds: r.data.adIds.map((id) => id.toLowerCase()) } };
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
  durationS: number;
  /** ISO times; the player re-checks them, so an ad ends on time even offline. */
  startsAt: string | null;
  endsAt: string | null;
  caption: { store: string; unit: string | null; floor: string | null } | null;
};
export type Feed = { version: string; items: FeedItem[] };

/** The items to play at `now` (dates are checked again on the device). */
export function playable(items: readonly FeedItem[], now: Date): FeedItem[] {
  const t = now.getTime();
  return items.filter((i) => (!i.startsAt || Date.parse(i.startsAt) <= t) && (!i.endsAt || t < Date.parse(i.endsAt)));
}
