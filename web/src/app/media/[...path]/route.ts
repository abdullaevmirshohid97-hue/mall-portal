// Public product photos: /media/p/<imageId>/<width>.webp (PRD F38), store
// logos: /media/l/<logoId>/<width>.webp, and screen ads: /media/a/<adId>.webp|mp4|webm
// (Stage 5 B).
// Only WebP copies of photos are served; originals live outside public/ and never
// leave the server. Paths are parsed strictly, so "../" tricks cannot reach other files.
// The proxy skips this route (paths with a file extension). In production the
// reverse proxy serves these files itself and rate-limits; this route is the
// fallback for development and single-server setups.
//
// Access: the URL is the key. Image ids are random UUIDv4 and are only shown to
// people who may see the product (cabinet, or the published page), so photos of a
// draft are not listed anywhere (decisions 2026-12-14). Ads are public anyway.
import { parseAdMediaPath } from "@/lib/ads";
import { parseMediaPath } from "@/lib/images";
import { openAdFile, openPublicVariant } from "@/server/media";

const COMMON = {
  // Ids are never reused, so a file never changes. 30 days (not a year), so a
  // deleted one drops out of browser and CDN caches in reasonable time.
  "Cache-Control": "public, max-age=2592000, immutable",
  "X-Content-Type-Options": "nosniff",
  "Cross-Origin-Resource-Policy": "same-site",
};

/** "bytes=100-" / "bytes=100-199" -> the range; suffix and multi ranges are not used by players. */
function parseRange(header: string | null): { start: number; end?: number } | null {
  const m = header ? /^bytes=(\d+)-(\d*)$/.exec(header.trim()) : null;
  if (!m) return null;
  return { start: Number(m[1]), end: m[2] ? Number(m[2]) : undefined };
}

export async function GET(request: Request, ctx: RouteContext<"/media/[...path]">) {
  const { path } = await ctx.params;
  const ad = parseAdMediaPath(path);
  if (ad) {
    const range = parseRange(request.headers.get("range"));
    const file = await openAdFile(ad.file, range ?? undefined);
    if (!file) return new Response("Not found", { status: 404 });
    if (range && file.start >= file.size) {
      return new Response(null, { status: 416, headers: { ...COMMON, "Content-Range": `bytes */${file.size}` } });
    }
    const headers: Record<string, string> = { ...COMMON, "Content-Type": ad.type, "Accept-Ranges": "bytes", "Content-Length": String(file.end - file.start + 1) };
    if (range) headers["Content-Range"] = `bytes ${file.start}-${file.end}/${file.size}`;
    return new Response(file.stream, { status: range ? 206 : 200, headers });
  }
  const parsed = parseMediaPath(path);
  if (!parsed) return new Response("Not found", { status: 404 });
  const file = await openPublicVariant(parsed.kind, parsed.imageId, parsed.width);
  if (!file) return new Response("Not found", { status: 404 });
  return new Response(file.stream, {
    headers: { ...COMMON, "Content-Type": "image/webp", "Content-Length": String(file.size) },
  });
}
