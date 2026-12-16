// Promotion banner upload for the cabinet (F6): POST the raw file bytes.
// Same guards and order as the other uploads:
//   1) same-origin  2) session + store  3) rate limit  4) capped read of the body.
import { MAX_UPLOAD_BYTES } from "@/lib/images";
import { promoActor, setPromotionBanner } from "@/server/promotions";
import { takeToken } from "@/server/rate-limit";
import { getTenant } from "@/server/tenant";
import { noStoreJson as json, readCapped, sameOrigin } from "@/server/upload";

const UPLOADS_PER_10_MIN = 30;

export async function POST(request: Request, ctx: RouteContext<"/api/cabinet/promotions/[id]/banner">) {
  if (!sameOrigin(request, process.env.CABINET_ORIGIN)) return json(403, { ok: false, error: "forbidden" });
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_UPLOAD_BYTES) return json(413, { ok: false, error: "imageTooBig" });
  const tenant = await getTenant();
  const actor = tenant && promoActor(tenant);
  if (!actor) return json(401, { ok: false, error: "unauthorized" });
  if (!takeToken(`promo-banner:${actor.userId}`, UPLOADS_PER_10_MIN, 10 * 60_000)) {
    return json(429, { ok: false, error: "tooMany" }, { "Retry-After": "60" });
  }
  const body = await readCapped(request, MAX_UPLOAD_BYTES);
  if (!body) return json(413, { ok: false, error: "imageTooBig" });
  const { id } = await ctx.params;
  const result = await setPromotionBanner({ kind: "store", a: actor }, id, body);
  if (result.ok) return json(200, { ok: true, status: result.status });
  const error = Object.values(result.errors)[0] ?? "unknown";
  const status = error === "notFound" ? 404 : error === "forbidden" ? 403 : error === "imageBusy" ? 503 : 422;
  return json(status, { ok: false, error });
}
