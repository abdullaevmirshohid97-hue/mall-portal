// Product photo rules (PRD F38). Pure functions: shared by the upload code,
// the cabinet UI and tests. Decision 2026-12-14: keep the original, serve WebP
// copies at fixed widths so a phone gets ~150 KB and a 4K screen gets full detail.

/** Widths of the WebP copies. 960 for phones, 1600 for the product page, 3840 for zoom and 4K screens. */
export const VARIANT_WIDTHS = [480, 960, 1600, 2560, 3840] as const;

export const MAX_UPLOAD_BYTES = 30 * 1024 * 1024; // ASSUMPTION #51
export const MAX_IMAGES_PER_PRODUCT = 8; // ASSUMPTION #51
/** Interior photos per store (F51). ASSUMPTION #82. The store_photos_guard trigger repeats this number. */
export const MAX_STORE_PHOTOS = 6;
/** Below this (long side, px) we refuse the photo. Developer 2026-12-16 (#58): only good camera-quality photos; 1600 px is where the "low quality" badge used to start. */
export const MIN_LONG_SIDE = 1600;
/** Longest side at most 4 × the shortest (1:4 covers tall banners; strips are refused). */
export const MAX_ASPECT_RATIO = 4;
/** Formats sharp can read in the prebuilt binaries. HEIC (iPhone default) is not one of them. */
export const UPLOAD_FORMATS = ["jpeg", "png", "webp"] as const;
export type UploadFormat = (typeof UPLOAD_FORMATS)[number];

// Store logos (admin uploads, Stage 2C). Square WebP copies; no original is kept.
/** Widths of the square logo copies: list cards (64 px), store page (88 px) at 1–3× density, kiosk. */
export const LOGO_WIDTHS = [128, 256, 512] as const;
/** Logos are small files; 5 MB is generous and keeps the upload cheap. */
export const MAX_LOGO_BYTES = 5 * 1024 * 1024;
/** Below this long side a logo is blurry at 3× density on the 88 px store header. */
export const MIN_LOGO_SIDE = 200;

/** URL of a logo copy; stores.logo_url keeps the 256 px one. */
export function logoUrl(logoId: string, width: number): string {
  return `/media/l/${logoId}/${width}.webp`;
}

export type Quality = "4k" | "2k" | "ok" | "low";

/** Badge shown on the card: 4K / 2K, fine, or "low quality" (long side under 1600 px). */
export function qualityOf(width: number, height: number): Quality {
  const long = Math.max(width, height);
  if (long >= 3840) return "4k";
  if (long >= 2048) return "2k";
  if (long >= 1600) return "ok";
  return "low";
}

/**
 * Which copies to make for a photo `width` px wide: every standard width that is
 * not larger than the original (no upscaling), plus the original width itself
 * when it falls between two steps, so the biggest copy keeps all its detail.
 */
export function variantWidthsFor(width: number): number[] {
  const out: number[] = VARIANT_WIDTHS.filter((w) => w <= width);
  const largest = VARIANT_WIDTHS[VARIANT_WIDTHS.length - 1];
  if (width < largest && !out.includes(width)) out.push(Math.round(width));
  return out.sort((a, b) => a - b);
}

/** srcset for <img>: "/media/p/<id>/480.webp 480w, ..." */
export function srcSet(imageId: string, widths: readonly number[]): string {
  return widths.map((w) => `${imageUrl(imageId, w)} ${w}w`).join(", ");
}

export function imageUrl(imageId: string, width: number): string {
  return `/media/p/${imageId}/${width}.webp`;
}

/** The copy closest to `wanted` px without going below it (or the largest there is). */
export function pickWidth(widths: readonly number[], wanted: number): number {
  const sorted = [...widths].sort((a, b) => a - b);
  return sorted.find((w) => w >= wanted) ?? sorted[sorted.length - 1];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Parses "p/<uuid>/<width>.webp" (product photo) or "l/<uuid>/<width>.webp"
 * (store logo) from a /media URL; null for anything else (no path tricks).
 */
export function parseMediaPath(parts: readonly string[]): { kind: "p" | "l"; imageId: string; width: number } | null {
  if (parts.length !== 3 || (parts[0] !== "p" && parts[0] !== "l") || !UUID.test(parts[1])) return null;
  const m = /^(\d{2,4})\.webp$/.exec(parts[2]);
  if (!m) return null;
  const kind = parts[0] === "l" ? "l" : "p";
  const width = Number(m[1]);
  const allowed = kind === "p" ? width >= 1 && width <= 3840 : (LOGO_WIDTHS as readonly number[]).includes(width);
  if (!allowed) return null;
  return { kind, imageId: parts[1].toLowerCase(), width };
}
