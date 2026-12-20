// Bot settings, all from the environment (.env, never the repo). The bot holds
// its own token, the webhook secret and the service token for the web app's
// internal API; it has no database settings at all (S24).

export type Config = {
  token: string;
  mode: "webhook" | "polling";
  webhookSecret: string;
  webhookPath: string;
  port: number;
  webInternalUrl: string;
  serviceToken: string;
  siteOrigin: string;
  mall: { address: string; hours: string; phone: string };
  version: string;
};

const TOKEN = /^[0-9]{5,16}:[A-Za-z0-9_-]{30,}$/;
// Telegram: 1-256 characters A-Z a-z 0-9 _ - (setWebhook secret_token).
const SECRET = /^[A-Za-z0-9_-]{32,256}$/;

/** Reads and checks the settings; throws one message that lists every problem. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const problems: string[] = [];
  const need = (name: string, ok: (v: string) => boolean, hint: string) => {
    const v = env[name]?.trim() ?? "";
    if (!ok(v)) problems.push(`${name}: ${hint}`);
    return v;
  };
  const mode = (env.BOT_MODE?.trim() || "webhook") as Config["mode"];
  if (mode !== "webhook" && mode !== "polling") problems.push("BOT_MODE: webhook or polling");
  const token = need("BOT_TOKEN", (v) => TOKEN.test(v), "the token from @BotFather");
  const webhookSecret = mode === "webhook" ? need("BOT_WEBHOOK_SECRET", (v) => SECRET.test(v), "32+ characters of A-Z a-z 0-9 _ -") : "";
  const serviceToken = need("BOT_SERVICE_TOKEN", (v) => v.length >= 32, "at least 32 characters, same value as in web/.env");
  const webInternalUrl = need("WEB_INTERNAL_URL", (v) => /^https?:\/\/[^\s/]+$/.test(v), "e.g. http://web:3000 (no path)");
  const siteOrigin = need("SITE_ORIGIN", (v) => /^https?:\/\/[^\s/]+$/.test(v), "the public site, e.g. https://poytaxt.uz");
  const port = Number(env.BOT_PORT ?? "8081");
  if (!Number.isInteger(port) || port < 1 || port > 65535) problems.push("BOT_PORT: 1-65535");
  const webhookPath = env.BOT_WEBHOOK_PATH?.trim() || "/telegram/webhook";
  if (!webhookPath.startsWith("/")) problems.push("BOT_WEBHOOK_PATH: starts with /");
  if (problems.length) throw new Error(`Bot settings:\n- ${problems.join("\n- ")}`);
  return {
    token,
    mode,
    webhookSecret,
    webhookPath,
    port,
    webInternalUrl,
    serviceToken,
    siteOrigin,
    mall: { address: env.MALL_ADDRESS?.trim() ?? "", hours: env.MALL_HOURS?.trim() ?? "", phone: env.MALL_PHONE?.trim() ?? "" },
    version: env.APP_VERSION?.trim() || "dev",
  };
}
