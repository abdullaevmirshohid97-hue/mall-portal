// What these tests protect (Stage 6):
//   * every bot text exists in all three languages;
//   * /start payloads: store card, QR spot (no counting), cabinet link;
//   * search: one hit opens the card, several give buttons, none says so;
//   * a tenant who lost access gets "no access", not the store;
//   * the web app being down or limiting gives a polite message, not silence;
//   * the webhook refuses a request without Telegram's secret header (S8), and
//     caps the body while reading it (a chunked body has no Content-Length).
import { request } from "node:http";
import type { AddressInfo } from "node:net";
import type { BotConfig, Context } from "grammy";
import { afterEach, describe, expect, it } from "vitest";
import { WebApiError, type StoreCard, type WebApi } from "./api.js";
import { LangStore, createBot, linksFor, menuKey, storeCardMessage, tashkentDate } from "./bot.js";
import { loadConfig } from "./config.js";
import { LANGS, TEXTS } from "./i18n.js";
import { parseStart } from "./payload.js";
import { createOutbox } from "./outbox.js";
import { createServerFor } from "./server.js";

const botInfo = {
  id: 42,
  is_bot: true,
  first_name: "POYTAXT",
  username: "poytaxt_test_bot",
  can_join_groups: false,
  can_read_all_group_messages: false,
  supports_inline_queries: false,
  can_connect_to_business: false,
  has_main_web_app: false,
} as unknown as NonNullable<BotConfig<Context>["botInfo"]>;

const card: StoreCard = {
  slug: "sharq-libos",
  name: { uz: "Sharq <Libos>", ru: "Шарк Либос" },
  description: { uz: "Milliy kiyimlar" },
  unit: "214",
  phone: "+998901112233",
  telegram: "@sharq_libos",
  hours: { open: "10:00", close: "22:00" },
  categories: [{ uz: "Kiyim" }],
  promotions: 2,
};

type Sent = { method: string; payload: Record<string, unknown> };

function harness(api: Partial<WebApi> = {}) {
  const calls: string[] = [];
  const full: WebApi = {
    searchStores: async () => ({ total: 0, stores: [] }),
    store: async () => null,
    promotions: async () => [],
    qr: async () => null,
    me: async () => ({ ok: false, error: "notLinked" }),
    link: async () => false,
    unlink: async () => false,
    purchases: async () => null,
    linkCustomer: async () => false,
    unlinkCustomer: async () => false,
    outbox: async () => [],
    ...api,
  };
  const spy = new Proxy(full, {
    get: (target, key: keyof WebApi) => (...args: unknown[]) => {
      calls.push(`${String(key)}(${args.map(String).join(",")})`);
      return (target[key] as (...a: unknown[]) => unknown)(...args);
    },
  });
  const bot = createBot({ config: { token: "1:x", siteOrigin: "https://poytaxt.test", mall: { address: "Toshkent, Amir Temur 1", hours: "10:00–22:00", phone: "" } }, api: spy, botInfo, langs: new LangStore() });
  const sent: Sent[] = [];
  bot.api.config.use(async (_prev, method, payload) => {
    sent.push({ method, payload: payload as Record<string, unknown> });
    return { ok: true, result: method === "sendMessage" ? { message_id: sent.length, date: 0, chat: { id: 1, type: "private" } } : true } as never;
  });
  let id = 0;
  const from = { id: 777, is_bot: false, first_name: "Ali", language_code: "uz" };
  const text = (t: string) =>
    bot.handleUpdate({
      update_id: ++id,
      message: {
        message_id: id,
        date: 0,
        chat: { id: 777, type: "private", first_name: "Ali" },
        from,
        text: t,
        ...(t.startsWith("/") ? { entities: [{ type: "bot_command", offset: 0, length: t.split(" ")[0]!.length }] } : {}),
      },
    } as never);
  const press = (data: string) =>
    bot.handleUpdate({ update_id: ++id, callback_query: { id: String(id), from, chat_instance: "x", data, message: { message_id: 1, date: 0, chat: { id: 777, type: "private", first_name: "Ali" } } } } as never);
  const messages = () => sent.filter((s) => s.method === "sendMessage").map((s) => String(s.payload.text));
  return { bot, sent, calls, text, press, messages };
}

describe("texts and helpers", () => {
  it("every language has every text", () => {
    const keys = Object.keys(TEXTS.uz).sort();
    for (const l of LANGS) expect(Object.keys(TEXTS[l]).sort()).toEqual(keys);
    for (const l of LANGS) for (const k of keys) expect(TEXTS[l][k as keyof typeof TEXTS.uz]).not.toBe("");
  });
  it("reads /start payloads strictly", () => {
    expect(parseStart("store-sharq-libos")).toEqual({ kind: "store", slug: "sharq-libos" });
    expect(parseStart("qr-kirish-a")).toEqual({ kind: "qr", code: "kirish-a" });
    expect(parseStart(`link-${"A".repeat(24)}`)).toEqual({ kind: "link", code: "A".repeat(24) });
    expect(parseStart("store-Bad_Slug")).toEqual({ kind: "none" });
    expect(parseStart("link-short")).toEqual({ kind: "none" });
    expect(parseStart("x".repeat(65))).toEqual({ kind: "none" });
    expect(parseStart(undefined)).toEqual({ kind: "none" });
  });
  it("escapes store data in the card and links to the site map", () => {
    const { text, keyboard } = storeCardMessage(card, "uz", linksFor("https://poytaxt.test", "uz"));
    expect(text).toContain("<b>Sharq &lt;Libos&gt;</b>");
    expect(text).toContain("214-do'kon");
    expect(text).toContain("Ish vaqti: 10:00–22:00");
    const urls = keyboard.inline_keyboard.flat().map((b) => ("url" in b ? b.url : ""));
    expect(urls).toEqual(["https://poytaxt.test/uz/map?store=sharq-libos&src=bot", "https://poytaxt.test/uz/stores/sharq-libos?src=bot", "https://t.me/sharq_libos"]);
  });
  it("knows the menu buttons in every language and dates in Tashkent", () => {
    expect(menuKey("🏷 Акции")).toBe("menuPromos");
    expect(menuKey("🏷 Aksiyalar")).toBe("menuPromos");
    expect(menuKey("aksiyalar")).toBeNull();
    expect(tashkentDate("2026-12-31T20:00:00.000Z")).toBe("2027-01-01");
  });
  it("refuses incomplete settings with one message", () => {
    expect(() => loadConfig({})).toThrow(/BOT_TOKEN[\s\S]*BOT_WEBHOOK_SECRET[\s\S]*BOT_SERVICE_TOKEN/);
    const ok = loadConfig({
      BOT_TOKEN: `123456:${"a".repeat(35)}`,
      BOT_WEBHOOK_SECRET: "s".repeat(40),
      BOT_SERVICE_TOKEN: "t".repeat(40),
      WEB_INTERNAL_URL: "http://web:3000",
      SITE_ORIGIN: "https://poytaxt.test",
    });
    expect(ok).toMatchObject({ mode: "webhook", port: 8081, webhookPath: "/telegram/webhook" });
  });
});

describe("visitor flows", () => {
  it("/start store-<slug> sends the welcome and the store card", async () => {
    const h = harness({ store: async () => card });
    await h.text("/start store-sharq-libos");
    expect(h.calls).toEqual(["store(777,sharq-libos)"]);
    expect(h.messages()[1]).toContain("Sharq &lt;Libos&gt;");
  });
  it("/start qr-<code> shows the spot and does not count again", async () => {
    const h = harness({ qr: async () => ({ code: "kirish-a", zoneKey: "kirish-janub", label: { uz: "Janubiy kirish" } }) });
    await h.text("/start qr-kirish-a");
    expect(h.calls).toEqual(["qr(777,kirish-a)"]); // the API's qr() only reads
    expect(h.messages()[1]).toContain("Janubiy kirish");
    const kb = h.sent[1]!.payload.reply_markup as { inline_keyboard: { url: string }[][] };
    expect(kb.inline_keyboard[0]![0]!.url).toBe("https://poytaxt.test/uz/map?from=kirish-janub&src=qr-kirish-a");
  });
  it("search: one hit opens the card, several give buttons, none says so", async () => {
    let hits = 1;
    const h = harness({
      searchStores: async () => ({ total: hits, stores: Array.from({ length: Math.min(hits, 8) }, (_, i) => ({ slug: `s-${i}`, name: { uz: `S ${i}` }, unit: null })) }),
      store: async (_tg, slug) => ({ ...card, slug }),
    });
    await h.text("sharq");
    expect(h.calls.at(-1)).toBe("store(777,s-0)");
    hits = 12;
    await h.text("kiyim");
    expect(h.messages().at(-1)).toBe("Topildi: 12. Birinchi 8 tasi:");
    await h.press("store:s-3");
    expect(h.calls.at(-1)).toBe("store(777,s-3)");
    hits = 0;
    await h.text("zzz");
    expect(h.messages().at(-1)).toBe(TEXTS.uz.notFound);
  });
  it("language choice changes the menu; unknown commands are not searched", async () => {
    const h = harness();
    await h.press("lang:ru");
    expect(h.messages().at(-1)).toBe(TEXTS.ru.welcome);
    await h.text("📍 Адрес и часы работы");
    expect(h.messages().at(-1)).toContain("Адрес: Toshkent, Amir Temur 1");
    await h.text("/nonsense");
    expect(h.calls).toEqual([]);
  });
  it("the web app being down or limiting gives a message", async () => {
    const h = harness({ promotions: async () => Promise.reject(new WebApiError(503)), searchStores: async () => Promise.reject(new WebApiError(429)) });
    await h.text("🏷 Aksiyalar");
    expect(h.messages().at(-1)).toBe(TEXTS.uz.busy);
    await h.text("sharq");
    expect(h.messages().at(-1)).toBe(TEXTS.uz.tooMany);
  });
});

describe("tenant flows", () => {
  it("links with a cabinet code and shows the store; lost access is refused", async () => {
    let access = true;
    const code = "Q".repeat(24);
    const h = harness({
      link: async (_tg, c) => c === code,
      me: async () =>
        access
          ? {
              ok: true,
              tenant: {
                store: { slug: "x", name: { uz: "Mening do'konim" }, unit: "5", status: "published", completeness: 80, phone: null, hours: null },
                perms: { canEditInfo: true, canEditCatalog: true, canPromote: true, canPromoCode: false },
                promotions: [{ id: "p", title: { uz: "Qish" }, status: "pending", startsAt: "2026-12-01T00:00:00Z", endsAt: "2026-12-30T00:00:00Z" }],
              },
            }
          : { ok: false, error: "noAccess" },
    });
    await h.text(`/start link-${code}`);
    expect(h.messages().at(-1)).toBe(TEXTS.uz.linked);
    await h.text(`/start link-${"Z".repeat(24)}`);
    expect(h.messages().at(-1)).toBe(TEXTS.uz.linkInvalid);
    await h.text("/mystore");
    expect(h.messages().at(-1)).toContain("Mening do'konim");
    expect(h.messages().at(-1)).toContain("Qish — tekshiruvda");
    access = false;
    await h.text("/mystore");
    expect(h.messages().at(-1)).toBe(TEXTS.uz.noAccess);
    // In a group the tenant view and link codes are refused before any API call.
    const before = h.calls.length;
    await h.bot.handleUpdate({
      update_id: 999,
      message: { message_id: 999, date: 0, chat: { id: -100, type: "group", title: "G" }, from: { id: 777, is_bot: false, first_name: "Ali" }, text: "/mystore", entities: [{ type: "bot_command", offset: 0, length: 8 }] },
    } as never);
    expect(h.messages().at(-1)).toBe(TEXTS.uz.privateOnly);
    expect(h.calls.length).toBe(before);
  });
});

describe("the customer's purchases (F43)", () => {
  const purchase = {
    receipt: "139",
    createdAt: "2026-12-20T20:30:00.000Z",
    totalUzs: 1776500,
    refundedUzs: 0,
    returnUntil: "2026-12-30T20:30:00.000Z",
    store: { slug: "sharq-libos", name: { uz: "Sharq <Libos>" }, unit: "214" },
    items: [{ title: "Ipak ko'ylak", variantLabel: "M", qty: 1 }],
  };
  it("links with the code from the site, then lists the purchases", async () => {
    const h = harness({ linkCustomer: async () => true, purchases: async () => [purchase] });
    await h.text(`/start me-${"B".repeat(24)}`);
    await h.text("/xaridlar");
    expect(h.calls).toEqual([`linkCustomer(777,${"B".repeat(24)})`, "purchases(777)"]);
    const msg = h.messages().at(-1)!;
    expect(msg).toContain("Sharq &lt;Libos&gt;");
    expect(msg).toContain("1 776 500 so'm");
    expect(msg).toContain("2026-12-21 · chek № 139 · qaytarish 2026-12-31 gacha"); // Tashkent days
  });
  it("tells an unlinked person how to connect and /unlink ends both links", async () => {
    const h = harness({ unlinkCustomer: async () => true });
    await h.text(TEXTS.uz.menuPurchases);
    expect(h.messages().at(-1)).toContain("Botni ulash");
    await h.text("/unlink");
    expect(h.calls).toEqual(["purchases(777)", "unlink(777)", "unlinkCustomer(777)"]);
    expect(h.messages().at(-1)).toBe(TEXTS.uz.unlinked);
  });
});

describe("promo messages (F33)", () => {
  it("sends each once, reports the result with the next call, also after a failed call", async () => {
    const h = harness();
    h.bot.api.config.use(async (prev, method, payload, signal) => {
      if (method === "sendMessage" && (payload as { chat_id: number }).chat_id === 2) throw new Error("blocked by the user");
      return prev(method, payload, signal);
    });
    const batches = [[{ id: "a", tg: "1", text: "Sharq: chegirma", unsubscribe: "https://poytaxt.test/uz/u/x" }, { id: "b", tg: "2", text: "Sharq: chegirma", unsubscribe: "https://poytaxt.test/uz/u/y" }]];
    const seen: unknown[] = [];
    let down = true;
    const out = createOutbox(h.bot, {
      outbox: async (done) => {
        seen.push(done);
        if (seen.length === 2 && down) {
          down = false;
          throw new Error("web is restarting");
        }
        return batches.shift() ?? [];
      },
    }, 0);
    expect(await out.tick()).toBe(2);
    await expect(out.tick()).rejects.toThrow("restarting");
    expect(await out.tick()).toBe(0);
    await out.tick();
    const report = [{ id: "a", ok: true }, { id: "b", ok: false }];
    expect(seen).toEqual([[], report, report, []]);
    expect(h.messages()).toEqual(["Sharq: chegirma"]);
  });
});

describe("webhook server", () => {
  let close: (() => void) | null = null;
  afterEach(() => close?.());
  it("refuses updates without the secret, answers health", async () => {
    const h = harness();
    const server = createServerFor(h.bot, { webhookPath: "/telegram/webhook", webhookSecret: "s".repeat(40), version: "0.6.0" });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    close = () => server.close();
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const update = JSON.stringify({ update_id: 1, message: { message_id: 1, date: 0, chat: { id: 1, type: "private" }, from: { id: 1, is_bot: false, first_name: "A" }, text: "hi" } });
    const wrong = await fetch(`${base}/telegram/webhook`, { method: "POST", body: update, headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": "nope" } });
    expect(wrong.status).toBe(401);
    const none = await fetch(`${base}/telegram/webhook`, { method: "POST", body: update, headers: { "content-type": "application/json" } });
    expect(none.status).toBe(401);
    const right = await fetch(`${base}/telegram/webhook`, { method: "POST", body: update, headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": "s".repeat(40) } });
    expect(right.status).toBe(200);
    expect(h.calls).toEqual(["searchStores(1,hi)"]);
    expect(await (await fetch(`${base}/health`)).json()).toEqual({ ok: true, version: "0.6.0" });
    expect((await fetch(`${base}/other`, { method: "POST" })).status).toBe(404);
  });

  it("caps the body while reading it, also a chunked body with no Content-Length", async () => {
    const h = harness();
    const server = createServerFor(h.bot, { webhookPath: "/telegram/webhook", webhookSecret: "s".repeat(40), version: "0.6.0" });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    close = () => server.close();
    const port = (server.address() as AddressInfo).port;
    // Sends `chunks` x 64 KB with Transfer-Encoding: chunked (no Content-Length).
    const chunked = (chunks: number) =>
      new Promise<number>((resolve, reject) => {
        const req = request(
          { host: "127.0.0.1", port, path: "/telegram/webhook", method: "POST", headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": "s".repeat(40) } },
          (res) => {
            res.resume();
            resolve(res.statusCode ?? 0);
          },
        );
        req.on("error", (e: NodeJS.ErrnoException) => (e.code === "ECONNRESET" || e.code === "EPIPE" ? resolve(-1) : reject(e)));
        const piece = Buffer.alloc(64 * 1024, 0x20);
        let sent = 0;
        const pump = () => {
          while (sent < chunks) {
            sent++;
            if (!req.write(piece)) return void req.once("drain", pump);
          }
          req.end();
        };
        pump();
      });
    expect(await chunked(20)).toBe(413); // 1.25 MB, past the 256 KB cap
    expect(h.calls).toEqual([]);
    const bad = await fetch(`http://127.0.0.1:${port}/telegram/webhook`, { method: "POST", body: "{not json", headers: { "x-telegram-bot-api-secret-token": "s".repeat(40) } });
    expect(bad.status).toBe(400);
    expect(h.calls).toEqual([]);
  });
});
