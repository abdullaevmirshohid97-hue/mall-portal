// Click SHOP API endpoint for one store (Stage 8 C): both Prepare (action=0) and
// Complete (action=1) come here: https://<site>/api/pay/click/<store id>.
// The signature (sign_string) is checked with the store's secret key; optional
// IP list CLICK_ALLOWED_IPS. Answers are JSON, HTTP 200.
import { ipAllowed, parseIpList } from "@/lib/payments";
import { clickWebhook } from "@/server/payments";
import { clientIp, takeToken } from "@/server/rate-limit";
import { readCapped } from "@/server/upload";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BODY = 8 * 1024;

export async function POST(request: Request, { params }: RouteContext<"/api/pay/click/[storeId]">): Promise<Response> {
  const { storeId } = await params;
  const ip = clientIp(request.headers);
  if (!UUID.test(storeId) || !ipAllowed(ip, parseIpList(process.env.CLICK_ALLOWED_IPS))) return new Response(null, { status: 404 });
  // Per IP here; the per-store budget only after the signature matched (clickWebhook).
  if (!takeToken(`pay:click:${ip}`, 120, 60_000)) return new Response(null, { status: 429 });
  const body = await readCapped(request, MAX_BODY);
  if (!body) return new Response(null, { status: 413 });
  const form = new URLSearchParams(body.toString("utf8"));
  const p: Record<string, string> = {};
  for (const [k, v] of form) if (!(k in p)) p[k] = v;
  return Response.json(await clickWebhook(storeId.toLowerCase(), p), { headers: { "Cache-Control": "no-store" } });
}
