// The screen device asks "am I still paired?" every 60 s (Stage 5 A). 401 sends
// it back to the pairing page; Stage 5 B adds the playlist to this answer.
import { cookies } from "next/headers";
import { SCREEN_COOKIE } from "@/lib/screens";
import { screenForToken } from "@/server/screens";

export async function GET(): Promise<Response> {
  const screen = await screenForToken((await cookies()).get(SCREEN_COOKIE)?.value);
  const headers = { "Cache-Control": "no-store" };
  if (!screen) return Response.json({ paired: false }, { status: 401, headers });
  return Response.json({ paired: true, screen: { id: screen.id, name: screen.name, kind: screen.kind, orientation: screen.orientation } }, { headers });
}
