import "server-only";
// SMS adapter (Stage 10; #37: the developer chose Eskiz.uz on 2026-12-23).
//   SMS_PROVIDER=eskiz notify.eskiz.uz with ESKIZ_EMAIL and ESKIZ_PASSWORD (the API
//                      secret from the Eskiz cabinet) and ESKIZ_FROM (the sender name);
//   SMS_PROVIDER=log   development: the text goes to the server log (never in production
//                      unless SMS_DEV_LOG=1 is also set, e.g. a closed demo);
//   SMS_PROVIDER=http  a JSON POST to SMS_HTTP_URL with "Authorization: Bearer SMS_HTTP_TOKEN"
//                      and {"to": "+998…", "text": "…"}; any 2xx = sent;
//   empty              no SMS: customers cannot sign in (the page says so).
// Phone numbers, texts, passwords and tokens are never written to logs in production.

/**
 * What happened to a message:
 *   sent         the provider took it;
 *   refused      it will not take this one (bad number, text): never left, not paid;
 *   unavailable  no provider, wrong password, blocked, out of money: nothing left, try later;
 *   unknown      no clear answer (timeout, 5xx): it may be on its way.
 */
export type SmsResult = "sent" | "refused" | "unavailable" | "unknown";
const resultOf = (status: number): SmsResult => (status < 300 ? "sent" : [401, 402, 403, 404, 429].includes(status) ? "unavailable" : status < 500 ? "refused" : "unknown");

const ESKIZ = "https://notify.eskiz.uz/api";
/** Eskiz tokens live 30 days; ours is renewed a little earlier and after any 401. */
const TOKEN_MS = 25 * 86_400_000;

let token: { value: string; until: number } | null = null;
let login: Promise<string | null> | null = null;

async function eskizLogin(): Promise<string | null> {
  const email = process.env.ESKIZ_EMAIL?.trim();
  const password = process.env.ESKIZ_PASSWORD?.trim();
  if (!email || !password) return null;
  const body = new FormData();
  body.set("email", email);
  body.set("password", password);
  const r = await fetch(`${ESKIZ}/auth/login`, { method: "POST", body, signal: AbortSignal.timeout(10_000) });
  if (!r.ok) {
    console.error(`sms: Eskiz sign-in refused (HTTP ${r.status})`);
    return null;
  }
  const value = ((await r.json()) as { data?: { token?: unknown } }).data?.token;
  if (typeof value !== "string" || !value) return null;
  token = { value, until: Date.now() + TOKEN_MS };
  return value;
}

/** One sign-in at a time: parallel messages wait for the same one. */
function eskizToken(): Promise<string | null> {
  if (token && token.until > Date.now()) return Promise.resolve(token.value);
  login ??= eskizLogin().finally(() => {
    login = null;
  });
  return login;
}

async function sendEskiz(to: string, text: string): Promise<SmsResult> {
  for (let attempt = 0; attempt < 2; attempt++) {
    // Nothing has left yet: any trouble with signing in is "try later".
    const bearer = await eskizToken().catch(() => null);
    if (!bearer) return "unavailable";
    const body = new FormData();
    body.set("mobile_phone", to.replace(/\D/g, ""));
    body.set("message", text);
    body.set("from", process.env.ESKIZ_FROM?.trim() || "4546");
    const r = await fetch(`${ESKIZ}/message/sms/send`, {
      method: "POST",
      headers: { authorization: `Bearer ${bearer}` },
      body,
      signal: AbortSignal.timeout(10_000),
    });
    if (r.status === 401 && attempt === 0) {
      // The token was revoked or expired early: sign in again, once.
      if (token?.value === bearer) token = null;
      continue;
    }
    // The answer's text may repeat the message (a sign-in code): log the status only.
    if (!r.ok) console.error(`sms: Eskiz refused a message (HTTP ${r.status})`);
    return resultOf(r.status);
  }
  return "unavailable";
}

export async function sendSms(to: string, text: string): Promise<SmsResult> {
  const provider = process.env.SMS_PROVIDER?.trim();
  if (provider === "log") {
    if (process.env.NODE_ENV === "production" && process.env.SMS_DEV_LOG !== "1") return "unavailable";
    console.info(`[sms] to ${to}: ${text}`);
    return "sent";
  }
  try {
    if (provider === "eskiz") return await sendEskiz(to, text);
    if (provider === "http") {
      const url = process.env.SMS_HTTP_URL?.trim();
      const secret = process.env.SMS_HTTP_TOKEN?.trim();
      if (!url?.startsWith("https://") || !secret) return "unavailable";
      const r = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${secret}` },
        body: JSON.stringify({ to, text }),
        signal: AbortSignal.timeout(10_000),
      });
      return resultOf(r.status);
    }
  } catch (e) {
    console.error("sms: the provider did not answer", e instanceof Error ? e.name : "");
    return "unknown";
  }
  return "unavailable";
}
