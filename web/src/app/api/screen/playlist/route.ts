// What a paired screen plays (Stage 5 B): GET /api/screen/playlist?locale=uz.
// 401 sends the device back to the pairing page. The Service Worker keeps the
// last good answer, so the screen keeps playing when the network is gone.
import { cookies } from "next/headers";
import { isLocale } from "@/lib/routing";
import { SCREEN_COOKIE } from "@/lib/screens";
import { deviceFeed } from "@/server/ads";
import { screenForToken } from "@/server/screens";

export async function GET(request: Request): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  const screen = await screenForToken((await cookies()).get(SCREEN_COOKIE)?.value);
  if (!screen) return Response.json({ paired: false }, { status: 401, headers });
  const asked = new URL(request.url).searchParams.get("locale") ?? "uz";
  const locale = isLocale(asked) ? asked : "uz";
  const feed = await deviceFeed(screen, locale);
  return Response.json({ paired: true, screen: { name: screen.name, kind: screen.kind, orientation: screen.orientation }, ...feed }, { headers });
}
