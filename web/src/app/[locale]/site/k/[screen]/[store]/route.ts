// The link in a kiosk's "Telefonga olish" QR (Stage 5 D; F35, F36):
// /<locale>/k/<screen id>/<store slug>?from=<zone>[&lift=1]. Counts one scan for
// that kiosk and store, then opens the route on the phone's map. Same counting
// rules as the sticker link /q/: once per phone in 10 minutes (cookie, not IP),
// no link-preview robots, caps per kiosk and per address. A bad link still
// opens the map, so an old QR never shows an error.
import { cookies } from "next/headers";
import { isPreviewBot, SCAN_WINDOW_S } from "@/lib/qr";
import { isLocale } from "@/lib/routing";
import { clientIp, takeToken } from "@/server/rate-limit";
import { recordKioskScan } from "@/server/screen-stats";

const WINDOW_MS = SCAN_WINDOW_S * 1000;
const PER_KIOSK = 600;
const PER_ADDRESS = 120;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ZONE = /^[A-Za-z0-9_-]{1,80}$/;

function go(location: string, setCookie?: string): Response {
  const headers = new Headers({ Location: location, "Cache-Control": "no-store" });
  if (setCookie) headers.append("Set-Cookie", setCookie);
  return new Response(null, { status: 302, headers });
}

export async function GET(request: Request, { params }: RouteContext<"/[locale]/site/k/[screen]/[store]">): Promise<Response> {
  const { locale: raw, screen, store } = await params;
  const locale = isLocale(raw) ? raw : "uz";
  if (!UUID.test(screen) || store.length > 64 || !SLUG.test(store)) return go(`/${locale}/map`);
  const q = new URL(request.url).searchParams;
  const target = new URLSearchParams({ store });
  const from = q.get("from");
  if (from && ZONE.test(from)) target.set("from", from);
  if (q.get("lift") === "1") target.set("lift", "1");
  target.set("src", "kiosk"); // analytics source (Stage 7 A)
  const location = `/${locale}/map?${target}`;

  const cookie = `ks_${screen.replace(/-/g, "").slice(0, 12)}_${store.slice(0, 24)}`;
  if (isPreviewBot(request.headers.get("user-agent")) || (await cookies()).has(cookie)) return go(location);
  const ip = clientIp(request.headers);
  // The address first: one address over its cap must not use up the kiosk's
  // budget (review 2026-12-20). The database also caps each hour (600).
  if (takeToken(`kiosk-qr:${screen}:${ip}`, PER_ADDRESS, WINDOW_MS) && takeToken(`kiosk-qr:${screen}`, PER_KIOSK, WINDOW_MS)) {
    await recordKioskScan(screen, store);
  }
  return go(location, `${cookie}=1; Max-Age=${SCAN_WINDOW_S}; Path=/; HttpOnly; SameSite=Lax`);
}
