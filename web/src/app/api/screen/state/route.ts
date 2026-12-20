// The screen device asks "am I still paired?" every 60 s (Stage 5 A). 401 sends
// it back to the pairing page. The player itself polls /api/screen/playlist
// (Stage 5 B); this short answer stays for the kiosk shell (Stage 5 B3).
import { cookies } from "next/headers";
import { SCREEN_COOKIE } from "@/lib/screens";
import { screenForToken } from "@/server/screens";

export async function GET(): Promise<Response> {
  const screen = await screenForToken((await cookies()).get(SCREEN_COOKIE)?.value);
  const headers = { "Cache-Control": "no-store" };
  if (!screen) return Response.json({ paired: false }, { status: 401, headers });
  return Response.json({ paired: true, screen: { id: screen.id, name: screen.name, kind: screen.kind, orientation: screen.orientation } }, { headers });
}
