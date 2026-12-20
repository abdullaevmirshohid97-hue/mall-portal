// A screen reports its counters (Stage 5 D): POST {events: [{kind, adId, storeId, at, n}]}.
// Guards: the screen's own origin -> device cookie -> rate limit -> capped read.
// The device keeps what it could not send (offline) and sends it later; the
// database drops counters older than 7 days or from the future.
import { cookies } from "next/headers";
import { MAX_STAT_BODY, parseStatBatch } from "@/lib/screen-stats";
import { screenOrigin } from "@/lib/routing";
import { SCREEN_COOKIE } from "@/lib/screens";
import { takeToken } from "@/server/rate-limit";
import { recordDeviceStats } from "@/server/screen-stats";
import { screenForToken } from "@/server/screens";
import { noStoreJson as json, readCapped, sameOrigin } from "@/server/upload";

/** A device sends once a minute; a few retries after a reconnect fit easily. */
const POSTS_PER_10_MIN = 40;

export async function POST(request: Request): Promise<Response> {
  if (Number(request.headers.get("content-length") ?? "0") > MAX_STAT_BODY) return json(413, { ok: false });
  if (!sameOrigin(request, screenOrigin(process.env.SCREEN_ORIGIN, process.env.ADMIN_ORIGIN))) return json(403, { ok: false });
  const screen = await screenForToken((await cookies()).get(SCREEN_COOKIE)?.value);
  if (!screen) return json(401, { ok: false });
  if (!takeToken(`screen-stats:${screen.id}`, POSTS_PER_10_MIN, 10 * 60_000)) return json(429, { ok: false }, { "Retry-After": "60" });
  const body = await readCapped(request, MAX_STAT_BODY);
  if (!body) return json(413, { ok: false });
  let raw: unknown;
  try {
    raw = JSON.parse(body.toString("utf8"));
  } catch {
    return json(400, { ok: false });
  }
  const events = parseStatBatch(raw);
  if (!events) return json(400, { ok: false });
  const counted = await recordDeviceStats(screen.id, events);
  return json(200, { ok: true, counted });
}
