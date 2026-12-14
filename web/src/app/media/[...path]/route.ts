// Public product photos: /media/p/<imageId>/<width>.webp (PRD F38).
// Only WebP copies are served; originals live outside public/ and never leave
// the server. Paths are parsed strictly, so "../" tricks cannot reach other files.
// The proxy skips this route (paths with a file extension).
import { parseMediaPath } from "@/lib/images";
import { readPublicVariant } from "@/server/media";

export async function GET(_request: Request, ctx: RouteContext<"/media/[...path]">) {
  const { path } = await ctx.params;
  const parsed = parseMediaPath(path);
  if (!parsed) return new Response("Not found", { status: 404 });
  const bytes = await readPublicVariant(parsed.imageId, parsed.width);
  if (!bytes) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "image/webp",
      // Image ids are never reused: a new photo gets a new id, so caching forever is safe.
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
