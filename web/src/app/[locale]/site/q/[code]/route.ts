// The link printed on a QR sticker (Stage 4 C; F15a, F19): /q/<code>.
// Records one scan and sends the visitor on: to the map with "You are here",
// to the bot, or (target "choice") to a page that offers both. An unknown or
// switched-off code opens the plain map, so an old sticker never shows an error.
//
// Counting (independent review 2026-12-16): one scan per phone and sticker in
// 10 minutes, remembered with a short cookie, NOT with the IP (the mall Wi-Fi
// puts everyone behind one address). Link-preview robots do not count. A cap per
// sticker and per address stops a script from pumping a counter.
import { cookies } from "next/headers";
import { isLocale } from "@/lib/routing";
import { isPreviewBot, mapPathFor, scanChannel, scanCookieName, SCAN_WINDOW_S, type QrChannel } from "@/lib/qr";
import { botUsername, telegramQrLink } from "@/lib/telegram";
import { recordScan, resolveQr } from "@/server/qr";
import { takeToken } from "@/server/rate-limit";

const WINDOW_MS = SCAN_WINDOW_S * 1000;
/** Counted scans per sticker in the window: ~1 a second, far above a real queue. */
const PER_STICKER = 600;
/** Counted scans per address and sticker in the window (a whole Wi-Fi shares one). */
const PER_ADDRESS = 120;

function go(location: string, setCookie?: string): Response {
  // A relative Location: the browser resolves it against the address it opened.
  const headers = new Headers({ Location: location, "Cache-Control": "no-store" });
  if (setCookie) headers.append("Set-Cookie", setCookie);
  return new Response(null, { status: 302, headers });
}

export async function GET(request: Request, { params }: RouteContext<"/[locale]/site/q/[code]">): Promise<Response> {
  const { locale: raw, code } = await params;
  const locale = isLocale(raw) ? raw : "uz";
  const point = await resolveQr(code);
  if (!point) return go(`/${locale}/map`);

  const bot = botUsername(process.env.TELEGRAM_BOT_USERNAME);
  const pick = new URL(request.url).searchParams.get("to");
  let channel: QrChannel | null = scanChannel(point.target, pick);
  // No bot yet (#80): everything goes to the site.
  if (!bot) channel = "site";
  if (channel === null) return go(`/${locale}/qr/${point.code}`);
  const target = channel === "bot" && bot ? telegramQrLink(bot, point.code) : mapPathFor(locale, point.code, point.zoneKey);

  const cookie = scanCookieName(point.id);
  if (isPreviewBot(request.headers.get("user-agent")) || (await cookies()).has(cookie)) return go(target);
  const ip = (process.env.AUTH_IP_HEADER && request.headers.get(process.env.AUTH_IP_HEADER)) || request.headers.get("x-real-ip") || "unknown";
  if (takeToken(`qr:${point.id}`, PER_STICKER, WINDOW_MS) && takeToken(`qr:${point.id}:${ip}`, PER_ADDRESS, WINDOW_MS)) {
    await recordScan(point.id, channel);
  }
  return go(target, `${cookie}=1; Max-Age=${SCAN_WINDOW_S}; Path=/; HttpOnly; SameSite=Lax`);
}
