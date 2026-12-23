// The screen device asks "am I still paired?" every 60 s (Stage 5 A). 401 sends
// it back to the pairing page. The player itself polls /api/screen/playlist
// (Stage 5 B); this short answer stays for the kiosk shell (Stage 5 B3).
import { cookies } from "next/headers";
import { SCREEN_COOKIE } from "@/lib/screens";
import { setScreenCookie } from "@/server/screen-cookie";
import { screenForToken } from "@/server/screens";

export async function GET(): Promise<Response> {
  const token = (await cookies()).get(SCREEN_COOKIE)?.value;
  const screen = await screenForToken(token);
  const headers = { "Cache-Control": "no-store" };
  if (!screen || !token) return Response.json({ paired: false }, { status: 401, headers });
  // Renew the device cookie while the screen stays paired (it would expire after ~400 days).
  await setScreenCookie(token);
  return Response.json({ paired: true, screen: { id: screen.id, name: screen.name, kind: screen.kind, orientation: screen.orientation } }, { headers });
}
