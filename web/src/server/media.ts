import "server-only";
// Product photo storage (PRD F38). The original is kept PRIVATE (it can carry
// GPS and camera data in EXIF); visitors only get WebP copies, which sharp writes
// without metadata. Layout under MEDIA_ROOT:
//   originals/<storeId>/<imageId>.<ext>   never served
//   public/p/<imageId>/<width>.webp       served by app/media/[...path]/route.ts
//   public/l/<logoId>/<width>.webp        store logos (square; no original kept)
// In production the reverse proxy serves public/ directly (decisions 2026-12-14).
import { createReadStream } from "node:fs";
import { mkdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import sharp, { type Metadata } from "sharp";
import {
  LOGO_WIDTHS,
  MAX_ASPECT_RATIO,
  MAX_LOGO_BYTES,
  MAX_UPLOAD_BYTES,
  MIN_LOGO_SIDE,
  MIN_LONG_SIDE,
  UPLOAD_FORMATS,
  variantWidthsFor,
  type UploadFormat,
} from "@/lib/images";

/**
 * 50 megapixels: an 8K photo is ~33 MP, a 4K one ~18 MP. Decoding is what costs
 * memory (4 bytes per pixel), so this stops "decompression bomb" files: a 2 MB
 * PNG can claim 10 000 × 10 000 px and need 400 MB of RAM.
 */
const MAX_PIXELS = 50_000_000;
const WEBP_QUALITY = 82;
/** At most this many photos are decoded at the same time in one server process. */
const MAX_PARALLEL = 2;

export function mediaRoot(): string {
  return path.resolve(/* turbopackIgnore: true */ process.env.MEDIA_ROOT || ".media");
}

export type ImageError = "imageTooBig" | "imageFormat" | "imageTooSmall" | "imageBroken" | "imageShape" | "imageBusy";

export type ProcessedImage = {
  width: number;
  height: number;
  bytes: number;
  format: UploadFormat;
  widths: number[];
};

// ------------------------------------------------------- concurrency gate

let running = 0;
const waiting: (() => void)[] = [];

/** Runs `work` when one of the MAX_PARALLEL slots is free (first come, first served). */
async function withSlot<T>(work: () => Promise<T>): Promise<T> {
  if (running >= MAX_PARALLEL) await new Promise<void>((resolve) => waiting.push(resolve));
  running++;
  try {
    return await work();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

/** Queue length, so the upload route can refuse work instead of piling it up. */
export function mediaQueueLength(): number {
  return waiting.length;
}

// ------------------------------------------------------------- inspection

/** Reads the photo's real format and size from its bytes (never trusts the file name or MIME type). */
export async function inspectImage(
  buffer: Buffer,
  limits: { maxBytes: number; minLongSide: number } = { maxBytes: MAX_UPLOAD_BYTES, minLongSide: MIN_LONG_SIDE },
): Promise<{ ok: true; image: ProcessedImage } | { ok: false; error: ImageError }> {
  if (buffer.byteLength > limits.maxBytes) return { ok: false, error: "imageTooBig" };
  let meta: Metadata;
  try {
    // Reads only the header: cheap, no pixel decoding.
    meta = await sharp(buffer, { limitInputPixels: MAX_PIXELS }).metadata();
  } catch {
    return { ok: false, error: "imageBroken" };
  }
  const format: string | undefined = meta.format === ("jpg" as string) ? "jpeg" : meta.format;
  if (!format || !(UPLOAD_FORMATS as readonly string[]).includes(format)) return { ok: false, error: "imageFormat" };
  if (!meta.width || !meta.height) return { ok: false, error: "imageBroken" };
  if (meta.width * meta.height > MAX_PIXELS) return { ok: false, error: "imageTooBig" };
  // EXIF orientation 5–8 means the camera stored it sideways: swap to the visible size.
  const sideways = (meta.orientation ?? 1) >= 5;
  const width = sideways ? meta.height : meta.width;
  const height = sideways ? meta.width : meta.height;
  if (Math.max(width, height) < limits.minLongSide) return { ok: false, error: "imageTooSmall" };
  // A 1000 × 20 000 strip is not a product photo and its copies would break WebP's 16 383 px limit.
  if (Math.max(width, height) / Math.min(width, height) > MAX_ASPECT_RATIO) return { ok: false, error: "imageShape" };
  return {
    ok: true,
    image: { width, height, bytes: buffer.byteLength, format: format as UploadFormat, widths: variantWidthsFor(width) },
  };
}

// ------------------------------------------------------------------ files

function publicDir(imageId: string) {
  return path.join(mediaRoot(), "public", "p", imageId);
}
function originalPath(storeId: string, imageId: string, format: UploadFormat) {
  return path.join(mediaRoot(), "originals", storeId, `${imageId}.${format === "jpeg" ? "jpg" : format}`);
}

/**
 * Writes the private original and every WebP copy. The photo is decoded ONCE:
 * the largest copy is made from the original, and the smaller ones from that
 * copy's pixels (cheaper and the same quality). Call removeImageFiles if the DB
 * insert fails.
 */
export async function writeImageFiles(storeId: string, imageId: string, buffer: Buffer, image: ProcessedImage) {
  const dir = publicDir(imageId);
  await mkdir(dir, { recursive: true });
  await mkdir(path.dirname(originalPath(storeId, imageId, image.format)), { recursive: true });
  await writeFile(originalPath(storeId, imageId, image.format), buffer);
  await withSlot(async () => {
    const widths = [...image.widths].sort((a, b) => b - a);
    const { data, info } = await sharp(buffer, { limitInputPixels: MAX_PIXELS })
      .rotate() // apply EXIF orientation; raw output carries no metadata (no GPS leaks)
      .resize({ width: widths[0], withoutEnlargement: true })
      .raw()
      .toBuffer({ resolveWithObject: true });
    const raw = { raw: { width: info.width, height: info.height, channels: info.channels } };
    for (const width of widths) {
      await sharp(data, raw).resize({ width }).webp({ quality: WEBP_QUALITY }).toFile(path.join(dir, `${width}.webp`));
    }
  });
}

/** Removes a photo's files. Never throws: a leftover file is logged, not fatal (the DB row is already gone). */
export async function removeImageFiles(storeId: string, imageId: string, format: string) {
  const targets = [publicDir(imageId)];
  if ((UPLOAD_FORMATS as readonly string[]).includes(format)) targets.push(originalPath(storeId, imageId, format as UploadFormat));
  for (const target of targets) {
    try {
      await rm(target, { recursive: true, force: true });
    } catch (error) {
      console.error(`media: could not remove ${path.relative(mediaRoot(), target)}`, error);
    }
  }
}

// ------------------------------------------------------------------ logos

export const LOGO_LIMITS = { maxBytes: MAX_LOGO_BYTES, minLongSide: MIN_LOGO_SIDE };

function logoDir(logoId: string) {
  return path.join(mediaRoot(), "public", "l", logoId);
}

/**
 * Square WebP copies of a logo: the whole logo fits inside the square on a
 * transparent background (wide wordmarks are not cut). EXIF is applied and dropped.
 */
export async function writeLogoFiles(logoId: string, buffer: Buffer) {
  const dir = logoDir(logoId);
  await mkdir(dir, { recursive: true });
  await withSlot(async () => {
    // Decode once into the largest square; the smaller copies come from its pixels.
    const widths = [...LOGO_WIDTHS].sort((a, b) => b - a);
    const { data, info } = await sharp(buffer, { limitInputPixels: MAX_PIXELS })
      .rotate()
      .resize({ width: widths[0], height: widths[0], fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const raw = { raw: { width: info.width, height: info.height, channels: info.channels } };
    for (const width of widths) {
      await sharp(data, raw).resize({ width, height: width }).webp({ quality: WEBP_QUALITY }).toFile(path.join(dir, `${width}.webp`));
    }
  });
}

/** Removes a logo's copies. Never throws (see removeImageFiles). */
export async function removeLogoFiles(logoId: string) {
  try {
    await rm(logoDir(logoId), { recursive: true, force: true });
  } catch (error) {
    console.error(`media: could not remove logo ${logoId}`, error);
  }
}

/** A stream of one public copy and its size, or null. kind, id and width must come from parseMediaPath. */
export async function openPublicVariant(kind: "p" | "l", imageId: string, width: number): Promise<{ stream: ReadableStream; size: number } | null> {
  const file = path.join(kind === "l" ? logoDir(imageId) : publicDir(imageId), `${width}.webp`);
  try {
    const { size } = await stat(file);
    return { stream: Readable.toWeb(createReadStream(file)) as ReadableStream, size };
  } catch {
    return null;
  }
}

// -------------------------------------------------------------- screen ads

/** Ad files (Stage 5 B): public/a/<adId>.webp|mp4|webm; the random id is the key. */
function adPath(file: string) {
  return path.join(mediaRoot(), "public", "a", file);
}

/**
 * A screen picture: EXIF orientation applied, metadata dropped, long side at
 * most `longSide`, one WebP file. Returns the stored size in bytes.
 */
export async function writeAdImage(file: string, buffer: Buffer, longSide: number): Promise<number> {
  await mkdir(path.dirname(adPath(file)), { recursive: true });
  return withSlot(async () => {
    const info = await sharp(buffer, { limitInputPixels: MAX_PIXELS })
      .rotate()
      .resize({ width: longSide, height: longSide, fit: "inside", withoutEnlargement: true })
      .webp({ quality: WEBP_QUALITY })
      .toFile(adPath(file));
    return info.size;
  });
}

/** A video is stored as uploaded (its container was checked by sniffVideo). */
export async function writeAdVideo(file: string, buffer: Buffer): Promise<void> {
  await mkdir(path.dirname(adPath(file)), { recursive: true });
  await writeFile(adPath(file), buffer);
}

/** Never throws (see removeImageFiles). */
export async function removeAdFile(file: string) {
  try {
    await rm(adPath(file), { force: true });
  } catch (error) {
    console.error(`media: could not remove ad ${file}`, error);
  }
}

/**
 * A stream of an ad file, whole or one byte range (videos are read in ranges by
 * browsers). `file` must come from parseAdMediaPath.
 */
export async function openAdFile(file: string, range?: { start: number; end?: number }): Promise<{ stream: ReadableStream; size: number; start: number; end: number } | null> {
  let size: number;
  try {
    size = (await stat(adPath(file))).size;
  } catch {
    return null;
  }
  const start = range?.start ?? 0;
  const end = Math.min(range?.end ?? size - 1, size - 1);
  if (start > end || start >= size) return { stream: new ReadableStream({ start: (c) => c.close() }), size, start: size, end: size - 1 };
  return { stream: Readable.toWeb(createReadStream(adPath(file), { start, end })) as ReadableStream, size, start, end };
}

// ---------------------------------------------------------- return photos

/** A customer's return photo (Stage 12): private/returns/<photoId>.webp, never public. */
function returnPhotoPath(photoId: string) {
  return path.join(mediaRoot(), "private", "returns", `${photoId}.webp`);
}

/** Checks, turns upright, drops EXIF (GPS), shrinks and stores one WebP. */
export async function writeReturnPhoto(photoId: string, buffer: Buffer, maxBytes: number, longSide: number): Promise<{ ok: true } | { ok: false; error: ImageError }> {
  const checked = await inspectImage(buffer, { maxBytes, minLongSide: 200 });
  if (!checked.ok) return checked;
  await mkdir(path.dirname(returnPhotoPath(photoId)), { recursive: true });
  try {
    await withSlot(() =>
      sharp(buffer, { limitInputPixels: MAX_PIXELS })
        .rotate()
        .resize({ width: longSide, height: longSide, fit: "inside", withoutEnlargement: true })
        .webp({ quality: WEBP_QUALITY })
        .toFile(returnPhotoPath(photoId)),
    );
  } catch {
    return { ok: false, error: "imageBroken" };
  }
  return { ok: true };
}

/** Never throws. */
export async function removeReturnPhoto(photoId: string) {
  try {
    await rm(returnPhotoPath(photoId), { force: true });
  } catch (error) {
    console.error(`media: could not remove return photo ${photoId}`, error);
  }
}

/** photoId must be a UUID read from the database (never from the URL). */
export async function openReturnPhoto(photoId: string): Promise<{ stream: ReadableStream; size: number } | null> {
  try {
    const { size } = await stat(returnPhotoPath(photoId));
    return { stream: Readable.toWeb(createReadStream(returnPhotoPath(photoId))) as ReadableStream, size };
  } catch {
    return null;
  }
}
