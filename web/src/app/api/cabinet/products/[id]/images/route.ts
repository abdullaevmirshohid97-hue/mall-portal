// Photo upload for the store cabinet (PRD F38): POST the raw file bytes.
// A route handler instead of a server action, so the order is
//   1) same-origin check  2) session + store  3) rate limit  4) read the body with a hard cap
// and nobody can make the server buffer 30 MB before we know who they are
// (security review 2026-12-14). Server actions keep Next's default 1 MB limit.
import { MAX_UPLOAD_BYTES } from "@/lib/images";
import { addProductImage } from "@/server/products";
import { takeToken } from "@/server/rate-limit";
import { getTenant, tenantActor } from "@/server/tenant";

/** Uploads per user: enough for a photo session (8 photos × several products), not for a flood. */
const UPLOADS_PER_10_MIN = 120;

const json = (status: number, body: unknown, extra: HeadersInit = {}) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", ...extra } });

function sameOrigin(request: Request): boolean {
  // Browsers always send Origin on POST; it must be our cabinet. Cookies are
  // SameSite=strict as well, so this is the second lock on the door.
  const origin = request.headers.get("origin");
  return Boolean(origin) && origin === process.env.CABINET_ORIGIN;
}

/** Reads at most `max` bytes; null if the body is larger (stops reading at once). */
async function readCapped(request: Request, max: number): Promise<Buffer | null> {
  if (!request.body) return Buffer.alloc(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

export async function POST(request: Request, ctx: RouteContext<"/api/cabinet/products/[id]/images">) {
  if (!sameOrigin(request)) return json(403, { ok: false, error: "forbidden" });
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_UPLOAD_BYTES) return json(413, { ok: false, error: "imageTooBig" });

  const tenant = await getTenant();
  const actor = tenant && tenantActor(tenant);
  if (!actor) return json(401, { ok: false, error: "unauthorized" });
  if (!takeToken(`upload:${actor.userId}`, UPLOADS_PER_10_MIN, 10 * 60_000)) {
    return json(429, { ok: false, error: "tooMany" }, { "Retry-After": "60" });
  }

  const body = await readCapped(request, MAX_UPLOAD_BYTES);
  if (!body) return json(413, { ok: false, error: "imageTooBig" });
  const { id } = await ctx.params;
  const result = await addProductImage(actor, id, body);
  if (result.ok) return json(201, { ok: true, id: result.id });
  const error = Object.values(result.errors)[0] ?? "unknown";
  const status = error === "notFound" ? 404 : error === "forbidden" ? 403 : error === "imageBusy" ? 503 : 422;
  return json(status, { ok: false, error });
}
