// Internal API for the Telegram bot (Stage 6; ARCHITECTURE 4.4, S8, S20, S24).
// Only the bot service calls it, with `Authorization: Bearer <BOT_SERVICE_TOKEN>`;
// the reverse proxy does not route /api/internal from the internet at all
// (DEPLOY.md). Every call names the Telegram user it is for (`tg`), which
// gives a per-user rate limit, and tenant calls read rights fresh each time.
//
//   GET  stores?q=…&tg=…          search (same as the site)
//   GET  stores/<slug>?tg=…       one store card
//   GET  promotions?tg=…          live promotions
//   GET  qr/<code>?tg=…           a sticker's spot (not counted again)
//   GET  me?tg=…                  tenant view (404 notLinked, 403 noAccess)
//   POST link   {tg, code}        link with a cabinet code
//   POST unlink {tg}
//   GET  purchases?tg=…          a linked customer's purchases (404 notLinked)
//   POST me-link {tg, code}      link a customer with a code from their profile
//   POST me-unlink {tg}
//   POST outbox {done}          promo messages: reports the sent ones, takes the next (no tg)
import { normalizeTerm } from "@/lib/analytics";
import { cleanSlug } from "@/lib/directory";
import { MAX_QUERY } from "@/lib/search";
import { botPromotions, botQr, botSearchStores, botStore, botTenant, claimTelegramLink, serviceAuthorized, telegramId, unlinkTelegramUser } from "@/server/bot";
import { botOutbox } from "@/server/campaigns";
import { claimCustomerTelegram, purchasesForTelegram, unlinkCustomerTelegramUser } from "@/server/customer-rights";
import { recordQuietly } from "@/server/analytics";
import { takeToken } from "@/server/rate-limit";
import { readCapped } from "@/server/upload";

/** Requests per Telegram user per minute: plenty for a person, not for a script. */
const PER_USER_PER_MIN = 40;
/** All bot users together per minute (many accounts must not flood the app). */
const ALL_PER_MIN = 1200;
const MAX_BODY = 4096;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

type Ctx = { params: Promise<{ path: string[] }> };

/** Service token, then the Telegram user and its rate limit. */
function gate(request: Request, rawTg: unknown): Response | bigint {
  if (!serviceAuthorized(request.headers.get("authorization"))) return json(401, { ok: false, error: "unauthorized" });
  const tg = telegramId(rawTg);
  if (tg === null) return json(400, { ok: false, error: "tg" });
  if (!takeToken(`bot:${tg}`, PER_USER_PER_MIN, 60_000) || !takeToken("bot:all", ALL_PER_MIN, 60_000)) {
    return json(429, { ok: false, error: "tooMany" });
  }
  return tg;
}

export async function GET(request: Request, { params }: Ctx): Promise<Response> {
  const { path } = await params;
  const q = new URL(request.url).searchParams;
  const tg = gate(request, q.get("tg"));
  if (tg instanceof Response) return tg;
  const [head, arg, extra] = path;
  if (extra !== undefined) return json(404, { ok: false, error: "notFound" });

  // Analytics (Stage 7 A, F12): searches, store cards and the promotions list
  // are counted with source "bot"; a failure there never breaks the reply.
  if (head === "stores" && arg === undefined) {
    const query = (q.get("q") ?? "").slice(0, MAX_QUERY);
    const found = await botSearchStores(query);
    const term = normalizeTerm(query);
    if (term) await recordQuietly({ kind: found.total ? "search" : "search_empty", source: "bot", store: null, term });
    return json(200, { ok: true, ...found });
  }
  if (head === "stores") {
    const slug = cleanSlug(arg);
    const store = slug ? await botStore(slug) : null;
    if (store) await recordQuietly({ kind: "store_view", source: "bot", store: store.slug, term: null });
    return store ? json(200, { ok: true, store }) : json(404, { ok: false, error: "notFound" });
  }
  if (head === "promotions" && arg === undefined) {
    await recordQuietly({ kind: "promo_view", source: "bot", store: null, term: null });
    return json(200, { ok: true, promotions: await botPromotions() });
  }
  if (head === "qr" && arg) {
    const point = await botQr(arg);
    return point ? json(200, { ok: true, point }) : json(404, { ok: false, error: "notFound" });
  }
  if (head === "me" && arg === undefined) {
    const r = await botTenant(tg);
    if (r.ok) return json(200, r);
    return json(r.error === "notLinked" ? 404 : 403, r);
  }
  if (head === "purchases" && arg === undefined) {
    const list = await purchasesForTelegram(tg);
    return list ? json(200, { ok: true, purchases: list }) : json(404, { ok: false, error: "notLinked" });
  }
  return json(404, { ok: false, error: "notFound" });
}

export async function POST(request: Request, { params }: Ctx): Promise<Response> {
  const { path } = await params;
  if (!serviceAuthorized(request.headers.get("authorization"))) return json(401, { ok: false, error: "unauthorized" });
  if (Number(request.headers.get("content-length") ?? "0") > MAX_BODY) return json(413, { ok: false, error: "tooBig" });
  let body: Record<string, unknown>;
  try {
    // Read with a byte cap: a chunked body has no Content-Length to check first.
    const raw = await readCapped(request, MAX_BODY);
    if (!raw) return json(413, { ok: false, error: "tooBig" });
    const parsed: unknown = JSON.parse(raw.toString("utf8"));
    if (!parsed || typeof parsed !== "object") return json(400, { ok: false, error: "body" });
    body = parsed as Record<string, unknown>;
  } catch {
    return json(400, { ok: false, error: "body" });
  }
  // The bot's own loop, not a person's request: no Telegram user to limit by.
  if (path.length === 1 && path[0] === "outbox") {
    if (!takeToken("bot:outbox", 30, 60_000)) return json(429, { ok: false, error: "tooMany" });
    return json(200, { ok: true, messages: await botOutbox(body.done) });
  }
  const tg = gate(request, body.tg);
  if (tg instanceof Response) return tg;
  if (path.length === 1 && path[0] === "link") {
    return (await claimTelegramLink(body.code, tg)) ? json(200, { ok: true }) : json(400, { ok: false, error: "codeInvalid" });
  }
  if (path.length === 1 && path[0] === "unlink") return json(200, { ok: true, unlinked: await unlinkTelegramUser(tg) });
  if (path.length === 1 && path[0] === "me-link") {
    return (await claimCustomerTelegram(body.code, tg)) ? json(200, { ok: true }) : json(400, { ok: false, error: "codeInvalid" });
  }
  if (path.length === 1 && path[0] === "me-unlink") return json(200, { ok: true, unlinked: await unlinkCustomerTelegramUser(tg) });
  return json(404, { ok: false, error: "notFound" });
}
