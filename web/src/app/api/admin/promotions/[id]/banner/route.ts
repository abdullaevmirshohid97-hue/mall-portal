// Banner upload for a mall campaign (F6), admin panel: POST the raw file bytes.
// Same-origin (ADMIN_ORIGIN) -> admin session with 2FA -> rate limit -> capped read.
import { MAX_UPLOAD_BYTES } from "@/lib/images";
import { getStaffSession } from "@/server/auth";
import { setPromotionBanner } from "@/server/promotions";
import { takeToken } from "@/server/rate-limit";
import { noStoreJson as json, readCapped, sameOrigin } from "@/server/upload";

const UPLOADS_PER_10_MIN = 30;

export async function POST(request: Request, ctx: RouteContext<"/api/admin/promotions/[id]/banner">) {
  if (!sameOrigin(request, process.env.ADMIN_ORIGIN)) return json(403, { ok: false, error: "forbidden" });
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_UPLOAD_BYTES) return json(413, { ok: false, error: "imageTooBig" });
  const session = await getStaffSession("admin");
  if (!session) return json(401, { ok: false, error: "unauthorized" });
  if (!takeToken(`promo-banner:${session.userId}`, UPLOADS_PER_10_MIN, 10 * 60_000)) {
    return json(429, { ok: false, error: "tooMany" }, { "Retry-After": "60" });
  }
  const body = await readCapped(request, MAX_UPLOAD_BYTES);
  if (!body) return json(413, { ok: false, error: "imageTooBig" });
  const { id } = await ctx.params;
  const result = await setPromotionBanner({ kind: "mall", a: { userId: session.userId, access: session.access } }, id, body);
  if (result.ok) return json(200, { ok: true, status: result.status });
  const error = Object.values(result.errors)[0] ?? "unknown";
  const status = error === "notFound" ? 404 : error === "forbidden" ? 403 : error === "imageBusy" ? 503 : 422;
  return json(status, { ok: false, error });
}
