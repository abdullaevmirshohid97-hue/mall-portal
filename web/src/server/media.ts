import "server-only";
// Product photo storage (PRD F38). The original is kept PRIVATE (it can carry
// GPS and camera data in EXIF); visitors only get WebP copies, which sharp writes
// without metadata. Layout under MEDIA_ROOT:
//   originals/<storeId>/<imageId>.<ext>   never served
//   public/p/<imageId>/<width>.webp       served by app/media/[...path]/route.ts
// In production the reverse proxy can serve public/ directly.
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp, { type Metadata } from "sharp";
import {
  MAX_UPLOAD_BYTES,
  MIN_LONG_SIDE,
  UPLOAD_FORMATS,
  variantWidthsFor,
  type UploadFormat,
} from "@/lib/images";

/** 100 megapixels: a 4K photo is ~18 MP; this stops "decompression bomb" files. */
const MAX_PIXELS = 100_000_000;
const WEBP_QUALITY = 82;

export function mediaRoot(): string {
  return path.resolve(process.env.MEDIA_ROOT || ".media");
}

export type ImageError = "imageTooBig" | "imageFormat" | "imageTooSmall" | "imageBroken";

export type ProcessedImage = {
  width: number;
  height: number;
  bytes: number;
  format: UploadFormat;
  widths: number[];
};

/** Reads the photo's real format and size from its bytes (never trusts the file name or MIME type). */
export async function inspectImage(buffer: Buffer): Promise<{ ok: true; image: ProcessedImage } | { ok: false; error: ImageError }> {
  if (buffer.byteLength > MAX_UPLOAD_BYTES) return { ok: false, error: "imageTooBig" };
  let meta: Metadata;
  try {
    meta = await sharp(buffer, { limitInputPixels: MAX_PIXELS }).metadata();
  } catch {
    return { ok: false, error: "imageBroken" };
  }
  const format: string | undefined = meta.format === ("jpg" as string) ? "jpeg" : meta.format;
  if (!format || !(UPLOAD_FORMATS as readonly string[]).includes(format)) return { ok: false, error: "imageFormat" };
  if (!meta.width || !meta.height) return { ok: false, error: "imageBroken" };
  // EXIF orientation 5–8 means the camera stored it sideways: swap to the visible size.
  const sideways = (meta.orientation ?? 1) >= 5;
  const width = sideways ? meta.height : meta.width;
  const height = sideways ? meta.width : meta.height;
  if (Math.max(width, height) < MIN_LONG_SIDE) return { ok: false, error: "imageTooSmall" };
  return {
    ok: true,
    image: { width, height, bytes: buffer.byteLength, format: format as UploadFormat, widths: variantWidthsFor(width) },
  };
}

function publicDir(imageId: string) {
  return path.join(mediaRoot(), "public", "p", imageId);
}
function originalPath(storeId: string, imageId: string, format: UploadFormat) {
  return path.join(mediaRoot(), "originals", storeId, `${imageId}.${format === "jpeg" ? "jpg" : format}`);
}

/** Writes the private original and every WebP copy. Call removeImageFiles if the DB insert fails. */
export async function writeImageFiles(storeId: string, imageId: string, buffer: Buffer, image: ProcessedImage) {
  const dir = publicDir(imageId);
  await mkdir(dir, { recursive: true });
  await mkdir(path.dirname(originalPath(storeId, imageId, image.format)), { recursive: true });
  await writeFile(originalPath(storeId, imageId, image.format), buffer);
  for (const width of image.widths) {
    await sharp(buffer, { limitInputPixels: MAX_PIXELS })
      .rotate() // apply EXIF orientation, then drop all metadata (no GPS leaks)
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: WEBP_QUALITY })
      .toFile(path.join(dir, `${width}.webp`));
  }
}

export async function removeImageFiles(storeId: string, imageId: string, format: string) {
  await rm(publicDir(imageId), { recursive: true, force: true });
  if ((UPLOAD_FORMATS as readonly string[]).includes(format)) {
    await rm(originalPath(storeId, imageId, format as UploadFormat), { force: true });
  }
}

/** Bytes of one public copy, or null. imageId and width must come from parseMediaPath. */
export async function readPublicVariant(imageId: string, width: number): Promise<Buffer | null> {
  try {
    return await readFile(path.join(publicDir(imageId), `${width}.webp`));
  } catch {
    return null;
  }
}
