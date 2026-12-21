import "server-only";
// SMS adapter (Stage 10; #37). The provider is not chosen yet (price, sender
// name registration), so:
//   SMS_PROVIDER=log   development: the text goes to the server log (never in production
//                      unless SMS_DEV_LOG=1 is also set, e.g. a closed demo);
//   SMS_PROVIDER=http  a JSON POST to SMS_HTTP_URL with "Authorization: Bearer SMS_HTTP_TOKEN"
//                      and {"to": "+998…", "text": "…"}; any 2xx = sent;
//   empty              no SMS: customers cannot sign in (the page says so).
// Phone numbers are not written to logs in production.

export async function sendSms(to: string, text: string): Promise<boolean> {
  const provider = process.env.SMS_PROVIDER?.trim();
  if (provider === "log") {
    if (process.env.NODE_ENV === "production" && process.env.SMS_DEV_LOG !== "1") return false;
    console.info(`[sms] to ${to}: ${text}`);
    return true;
  }
  if (provider === "http") {
    const url = process.env.SMS_HTTP_URL?.trim();
    const token = process.env.SMS_HTTP_TOKEN?.trim();
    if (!url?.startsWith("https://") || !token) return false;
    try {
      const r = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({ to, text }),
        signal: AbortSignal.timeout(10_000),
      });
      return r.ok;
    } catch {
      return false;
    }
  }
  return false;
}
