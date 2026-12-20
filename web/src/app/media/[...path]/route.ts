// Public product photos: /media/p/<imageId>/<width>.webp (PRD F38), and store
// logos: /media/l/<logoId>/<width>.webp.
// Only WebP copies are served; originals live outside public/ and never leave
// the server. Paths are parsed strictly, so "../" tricks cannot reach other files.
// The proxy skips this route (paths with a file extension). In production the
// reverse proxy serves these files itself and rate-limits; this route is the
// fallback for development and single-server setups.
//
// Access: the URL is the key. Image ids are random UUIDv4 and are only shown to
// people who may see the product (cabinet, or the published page), so photos of a
// draft are not listed anywhere (decisions 2026-12-14).
import { parseMediaPath } from "@/lib/images";
import { openPublicVariant } from "@/server/media";

export async function GET(_request: Request, ctx: RouteContext<"/media/[...path]">) {
  const { path } = await ctx.params;
  const parsed = parseMediaPath(path);
  if (!parsed) return new Response("Not found", { status: 404 });
  const file = await openPublicVariant(parsed.kind, parsed.imageId, parsed.width);
  if (!file) return new Response("Not found", { status: 404 });
  return new Response(file.stream, {
    headers: {
      "Content-Type": "image/webp",
      "Content-Length": String(file.size),
      // Ids are never reused, so a copy never changes. 30 days (not a year), so a
      // deleted photo drops out of browser and CDN caches in reasonable time.
      "Cache-Control": "public, max-age=2592000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "same-site",
    },
  });
}
