// The webhook HTTP server: Telegram's POSTs at BOT_WEBHOOK_PATH, checked by
// the secret header Telegram sends with each one (X-Telegram-Bot-Api-Secret-Token,
// set by setWebhook); GET /health for monitoring. Everything else is 404.
import { createHash, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { webhookCallback, type Bot } from "grammy";
import type { Config } from "./config.js";

/** Telegram's update bodies are small; anything bigger is not from Telegram. */
const MAX_UPDATE_BYTES = 256 * 1024;

const digest = (s: string) => createHash("sha256").update(s).digest();

/** Telegram's secret header, compared in constant time (grammY checks it again). */
export function secretMatches(header: string | string[] | undefined, secret: string): boolean {
  return typeof header === "string" && secret.length > 0 && timingSafeEqual(digest(header), digest(secret));
}

export function createServerFor(bot: Bot, config: Pick<Config, "webhookPath" | "webhookSecret" | "version">) {
  const handle = webhookCallback(bot, "http", { secretToken: config.webhookSecret });
  return createServer((req: IncomingMessage, res: ServerResponse) => {
    const path = (req.url ?? "").split("?")[0];
    if (req.method === "GET" && path === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ ok: true, version: config.version }));
      return;
    }
    if (req.method !== "POST" || path !== config.webhookPath) {
      res.writeHead(404).end();
      return;
    }
    // Checked before anything else, so a stranger's POST never reaches grammY.
    if (!secretMatches(req.headers["x-telegram-bot-api-secret-token"], config.webhookSecret)) {
      res.writeHead(401).end();
      return;
    }
    if (Number(req.headers["content-length"] ?? "0") > MAX_UPDATE_BYTES) {
      res.writeHead(413).end();
      return;
    }
    // A failed update (Telegram unreachable for getMe, a handler bug) must not
    // take the process down: log it and let Telegram retry the update.
    handle(req, res).catch((e: unknown) => {
      console.error("bot: webhook update failed", e instanceof Error ? e.message : e);
      if (!res.headersSent) res.writeHead(500).end();
    });
  });
}
