// Screen ad upload (Stage 5 B): POST the raw file bytes; ?name=<file name>&orientation=portrait|landscape
// (the orientation is used for videos; a picture's comes from its pixels).
// Same guards and order as the logo upload: same-origin (ADMIN_ORIGIN) -> admin
// session with 2FA -> rate limit -> capped read. The ads service checks the
// "screens" section, sniffs the bytes and audits.
import { MAX_AD_VIDEO_BYTES } from "@/lib/ads";
import { uploadAd } from "@/server/ads";
import { getStaffSession } from "@/server/auth";
import { takeToken } from "@/server/rate-limit";
import { noStoreJson as json, readCapped, sameOrigin } from "@/server/upload";

/** Uploads per staff member: a campaign's worth, not a flood of 100 MB bodies. */
const UPLOADS_PER_10_MIN = 30;
/** Bodies being read or checked at once in this process: each may hold up to 100 MB in memory. */
const MAX_IN_FLIGHT = 2;
let inFlight = 0;

export async function POST(request: Request) {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_AD_VIDEO_BYTES) return json(413, { ok: false, error: "videoTooBig" });
  if (!sameOrigin(request, process.env.ADMIN_ORIGIN)) return json(403, { ok: false, error: "forbidden" });
  const session = await getStaffSession("admin");
  if (!session) return json(401, { ok: false, error: "unauthorized" });
  if (!takeToken(`ad-upload:${session.userId}`, UPLOADS_PER_10_MIN, 10 * 60_000)) {
    return json(429, { ok: false, error: "tooMany" }, { "Retry-After": "60" });
  }
  if (inFlight >= MAX_IN_FLIGHT) return json(503, { ok: false, error: "imageBusy" }, { "Retry-After": "10" });
  inFlight++;
  let r: Awaited<ReturnType<typeof uploadAd>>;
  try {
    const body = await readCapped(request, MAX_AD_VIDEO_BYTES);
    if (!body) return json(413, { ok: false, error: "videoTooBig" });
    if (!body.byteLength) return json(422, { ok: false, error: "mediaFormat" });
    const q = new URL(request.url).searchParams;
    r = await uploadAd({ userId: session.userId, access: session.access }, body, { name: q.get("name"), orientation: q.get("orientation") });
  } finally {
    inFlight--;
  }
  if (r.ok) return json(200, { ok: true, id: r.id });
  const error = Object.values(r.errors)[0] ?? "unknown";
  const status = error === "forbidden" ? 403 : error === "imageBusy" ? 503 : error === "videoTooBig" || error === "imageTooBig" ? 413 : 422;
  return json(status, { ok: false, error });
}
