// Payme Merchant API endpoint for one store (Stage 8 B). The store sets this URL
// in its Payme Business cabinet: https://<site>/api/pay/payme/<store id>.
// Who may call: only Payme (optional IP list PAYME_ALLOWED_IPS) with the store's
// key in Basic auth; everything else gets a JSON-RPC error. Always HTTP 200,
// as the protocol expects.
import { paymeParseError } from "@/lib/payme";
import { ipAllowed, parseIpList } from "@/lib/payments";
import { paymeWebhook } from "@/server/payments";
import { clientIp, takeToken } from "@/server/rate-limit";
import { readCapped } from "@/server/upload";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BODY = 16 * 1024;

const answer = (body: unknown) => Response.json(body, { status: 200, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request, { params }: RouteContext<"/api/pay/payme/[storeId]">): Promise<Response> {
  const { storeId } = await params;
  const ip = clientIp(request.headers);
  if (!UUID.test(storeId) || !ipAllowed(ip, parseIpList(process.env.PAYME_ALLOWED_IPS))) return new Response(null, { status: 404 });
  // Payme sends a few calls per payment; a flood (or a key guesser) is cut here per IP.
  // The per-store budget is taken only after the key matched (paymeWebhook).
  if (!takeToken(`pay:payme:${ip}`, 120, 60_000)) return new Response(null, { status: 429 });
  const body = await readCapped(request, MAX_BODY);
  if (!body) return new Response(null, { status: 413 });
  let raw: unknown;
  try {
    raw = JSON.parse(body.toString("utf8"));
  } catch {
    return answer(paymeParseError());
  }
  return answer(await paymeWebhook(storeId.toLowerCase(), request.headers.get("authorization"), raw));
}
