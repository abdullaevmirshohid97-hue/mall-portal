// The webhook HTTP server: Telegram's POSTs at BOT_WEBHOOK_PATH, checked by
// the secret header Telegram sends with each one (X-Telegram-Bot-Api-Secret-Token,
// set by setWebhook); GET /health for monitoring. Everything else is 404.
import { createHash, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { webhookCallback, type Bot } from "grammy";
import type { Update } from "grammy/types";
import type { Config } from "./config.js";

/** Telegram's update bodies are small; anything bigger is not from Telegram. */
const MAX_UPDATE_BYTES = 256 * 1024;

const digest = (s: string) => createHash("sha256").update(s).digest();

/** Telegram's secret header, compared in constant time (grammY checks it again). */
export function secretMatches(header: string | string[] | undefined, secret: string): boolean {
  return typeof header === "string" && secret.length > 0 && timingSafeEqual(digest(header), digest(secret));
}

/**
 * Reads the request body, at most `max` bytes. Content-Length alone is not
 * enough: a chunked request has none. Past the limit it stops reading and
 * answers null (the caller answers 413 and closes the connection).
 */
export function readBody(req: IncomingMessage, max: number): Promise<Buffer | null> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let settled = false;
    const finish = (value: Buffer | null) => {
      if (settled) return;
      settled = true;
      req.off("data", onData);
      resolve(value);
    };
    const onData = (chunk: Buffer) => {
      size += chunk.length;
      if (size > max) {
        req.pause();
        finish(null);
        return;
      }
      chunks.push(chunk);
    };
    req.on("data", onData);
    req.once("end", () => finish(Buffer.concat(chunks)));
    req.once("error", (e) => {
      if (settled) return;
      settled = true;
      reject(e);
    });
  });
}

/**
 * grammY adapter for a body this server already read (and capped). The secret
 * header was checked before; grammY checks it again with `secretToken`.
 */
const readUpdate = (update: Update, header: string | undefined, res: ServerResponse) => ({
  update,
  header,
  end: () => res.end(),
  respond: (json: string) => res.writeHead(200, { "Content-Type": "application/json" }).end(json),
  unauthorized: () => res.writeHead(401).end("secret token is wrong"),
});

export function createServerFor(bot: Bot, config: Pick<Config, "webhookPath" | "webhookSecret" | "version">) {
  const handle = webhookCallback(bot, readUpdate, { secretToken: config.webhookSecret });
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
    const fail = (e: unknown) => {
      console.error("bot: webhook update failed", e instanceof Error ? e.message : e);
      if (!res.headersSent) res.writeHead(500).end();
    };
    readBody(req, MAX_UPDATE_BYTES)
      .then((body) => {
        if (!body) {
          // Over the cap (also a chunked body with no Content-Length). Closing a
          // socket with unread bytes resets it and the client may lose the 413,
          // so throw the rest away (nothing is kept) until it ends or 1 s passes.
          const refuse = () => {
            clearTimeout(timer);
            req.off("end", refuse);
            if (!res.headersSent) res.writeHead(413, { Connection: "close" }).end(() => req.destroy());
          };
          const timer = setTimeout(refuse, 1000);
          req.once("end", refuse);
          req.resume();
          return;
        }
        let update: Update;
        try {
          update = JSON.parse(body.toString("utf8")) as Update;
        } catch {
          res.writeHead(400).end();
          return;
        }
        const header = req.headers["x-telegram-bot-api-secret-token"];
        return handle(update, typeof header === "string" ? header : undefined, res);
      })
      .catch(fail);
  });
}
