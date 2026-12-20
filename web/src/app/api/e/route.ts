// The site's analytics beacon (Stage 7 A; F12). The browser tracker posts one
// small JSON event: {k: kind, src: source, s?: store slug, t?: search term}.
// Nothing about the visitor is stored (no IP, no user agent, no cookie); the IP
// only feeds the in-memory rate limit. Always answers 204, so a script learns
// nothing from the reply; the database checks the store and caps each hour.
import { isPreviewBot } from "@/lib/qr";
import { parseSiteEvent, sameSiteOrigin } from "@/lib/analytics";
import { siteOrigin } from "@/lib/routing";
import { recordSiteEvent } from "@/server/analytics";
import { clientIp, takeToken } from "@/server/rate-limit";
import { readCapped } from "@/server/upload";

const MAX_BODY = 1024;
/** Events per address per minute: a person browsing sends a few. */
const PER_ADDRESS = 60;
/** All visitors together per minute (a flood must not fill the database). */
const ALL = 6000;
/** Robots and test browsers are not visitors (isPreviewBot covers link previews and headless browsers). */
const NOT_A_PERSON = /crawl|spider|slurp|lighthouse|node-fetch|axios|go-http|python/i;

const done = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request): Promise<Response> {
  if (!sameSiteOrigin(request.headers.get("origin"), siteOrigin(process.env.SITE_ORIGIN, process.env.ADMIN_ORIGIN))) {
    return new Response(null, { status: 403 });
  }
  const ua = request.headers.get("user-agent");
  if (isPreviewBot(ua) || NOT_A_PERSON.test(ua ?? "")) return done();
  const ip = clientIp(request.headers);
  if (!takeToken(`e:${ip}`, PER_ADDRESS, 60_000) || !takeToken("e:all", ALL, 60_000)) return done();
  const body = await readCapped(request, MAX_BODY);
  if (!body) return new Response(null, { status: 413 });
  let raw: unknown;
  try {
    raw = JSON.parse(body.toString("utf8"));
  } catch {
    return done();
  }
  const event = parseSiteEvent(raw);
  if (event) {
    try {
      await recordSiteEvent(event);
    } catch (err) {
      console.error("analytics: event not counted", err instanceof Error ? err.message : err);
    }
  }
  return done();
}
