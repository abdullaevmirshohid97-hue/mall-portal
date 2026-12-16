// The link printed on a QR sticker (Stage 4 C; F15a, F19): /q/<code>.
// Records one scan and sends the visitor on: to the map with "You are here",
// to the bot, or (target "choice") to a page that offers both. An unknown or
// switched-off code opens the plain map, so an old sticker never shows an error.
import { isLocale } from "@/lib/routing";
import { mapPathFor, scanChannel, type QrChannel } from "@/lib/qr";
import { botUsername, telegramQrLink } from "@/lib/telegram";
import { recordScan, resolveQr } from "@/server/qr";
import { takeToken } from "@/server/rate-limit";

/** One counted scan per visitor and sticker in this window; more scans still redirect. */
const SCAN_WINDOW_MS = 10 * 60 * 1000;

function go(location: string): Response {
  // A relative Location: the browser resolves it against the address it opened.
  return new Response(null, { status: 302, headers: { Location: location, "Cache-Control": "no-store" } });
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

  const ip = (process.env.AUTH_IP_HEADER && request.headers.get(process.env.AUTH_IP_HEADER)) || request.headers.get("x-real-ip") || "unknown";
  if (takeToken(`qr:${point.id}:${ip}`, 1, SCAN_WINDOW_MS)) await recordScan(point.id, channel);

  return go(channel === "bot" && bot ? telegramQrLink(bot, point.code) : mapPathFor(locale, point.code, point.zoneKey));
}
