// The POYTAXT bot (Stage 6; F7, F8, F19). Visitors: store search, store card
// with the route on the site map, promotions, mall address and contacts, the
// site. Tenants: link the account with a cabinet code, see the store and its
// promotions. Every answer comes from the web app's internal API; the bot keeps
// only each chat's language in memory.
import { Bot, InlineKeyboard, Keyboard, type Context } from "grammy";
import type { BotConfig } from "grammy";
import { WebApiError, type Promotion, type Purchase, type StoreCard, type Tenant, type Text, type WebApi } from "./api.js";
import type { Config } from "./config.js";
import { LANGS, TEXTS, langFromTelegram, t, type Key, type Lang } from "./i18n.js";
import { parseStart } from "./payload.js";

/** Chats whose language we remember; the oldest are forgotten first. */
const MAX_LANGS = 50_000;

/** Each chat's chosen language (in memory: a restart falls back to Telegram's language). */
export class LangStore {
  private map = new Map<number, Lang>();
  get(id: number, telegramCode?: string): Lang {
    return this.map.get(id) ?? langFromTelegram(telegramCode);
  }
  set(id: number, lang: Lang): void {
    this.map.delete(id);
    this.map.set(id, lang);
    if (this.map.size > MAX_LANGS) this.map.delete(this.map.keys().next().value!);
  }
}

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const pick = (text: Text | null | undefined, lang: Lang) => text?.[lang] || text?.uz || text?.cy || text?.ru || "";

const TG_HANDLE = /^[A-Za-z][A-Za-z0-9_]{4,31}$/;
const TASHKENT_MS = 5 * 3_600_000;

/** "2026-12-31": a Tashkent calendar day (the site's promotion days are Tashkent days). */
export function tashkentDate(iso: string): string {
  return new Date(new Date(iso).getTime() + TASHKENT_MS).toISOString().slice(0, 10);
}

export type Links = ReturnType<typeof linksFor>;
// ?src=bot: the site counts a visit from these links as coming from the bot (Stage 7 A, F12).
export function linksFor(site: string, lang: Lang) {
  return {
    home: `${site}/${lang}?src=bot`,
    map: `${site}/${lang}/map?src=bot`,
    promotions: `${site}/${lang}/promotions?src=bot`,
    purchases: `${site}/${lang}/profile?src=bot`,
    store: (slug: string) => `${site}/${lang}/stores/${slug}?src=bot`,
    route: (slug: string) => `${site}/${lang}/map?${new URLSearchParams({ store: slug, src: "bot" })}`,
    here: (zoneKey: string | null, code: string) => {
      const q = new URLSearchParams();
      if (zoneKey) q.set("from", zoneKey);
      q.set("src", `qr-${code}`);
      return `${site}/${lang}/map?${q}`;
    },
  };
}

/** The store card message: HTML text and its buttons. */
export function storeCardMessage(s: StoreCard, lang: Lang, links: Links): { text: string; keyboard: InlineKeyboard } {
  const lines = [`<b>${esc(pick(s.name, lang))}</b>`];
  if (s.unit) lines.push(esc(t(lang, "unit", { unit: s.unit })));
  const cats = s.categories.map((c) => pick(c, lang)).filter(Boolean);
  if (cats.length) lines.push(esc(cats.join(", ")));
  const about = pick(s.description, lang);
  if (about) lines.push("", esc(about.length > 600 ? `${about.slice(0, 600)}…` : about));
  lines.push("");
  if (s.hours) lines.push(esc(t(lang, "hours", s.hours)));
  if (s.phone) lines.push(esc(t(lang, "phone", { phone: s.phone })));
  if (s.promotions > 0) lines.push(esc(t(lang, "promosAtStore", { count: s.promotions })));
  const keyboard = new InlineKeyboard().url(t(lang, "btnRoute"), links.route(s.slug)).row().url(t(lang, "btnStorePage"), links.store(s.slug));
  const handle = s.telegram?.replace(/^@/, "");
  if (handle && TG_HANDLE.test(handle)) keyboard.row().url(t(lang, "btnTelegram"), `https://t.me/${handle}`);
  return { text: lines.join("\n").replace(/\n{3,}/g, "\n\n").trim(), keyboard };
}

export function promotionsMessage(list: Promotion[], lang: Lang, links: Links): { text: string; keyboard: InlineKeyboard } {
  const keyboard = new InlineKeyboard();
  // The way to each promotion's store (F36), one button per store.
  const shown = new Set<string>();
  for (const p of list) {
    if (!p.store || p.store.floor === null || shown.has(p.store.slug)) continue;
    shown.add(p.store.slug);
    keyboard.url(`🧭 ${pick(p.store.name, lang)}`.slice(0, 60), links.route(p.store.slug)).row();
  }
  keyboard.url(t(lang, "btnAllPromos"), links.promotions);
  if (!list.length) return { text: esc(t(lang, "noPromos")), keyboard };
  const lines = [esc(t(lang, "promos")), ""];
  for (const p of list) {
    const who = p.store ? pick(p.store.name, lang) + (p.store.floor !== null ? ` · ${t(lang, "floor", { n: p.store.floor < 1 ? `B${1 - p.store.floor}` : p.store.floor })}` : "") + (p.store.unit ? ` · ${t(lang, "unit", { unit: p.store.unit })}` : "") : t(lang, "mallCampaign");
    lines.push(`• <b>${esc(pick(p.title, lang))}</b>`, `  ${esc(who)} — ${esc(t(lang, "until", { date: tashkentDate(p.endsAt) }))}`);
  }
  return { text: lines.join("\n"), keyboard };
}

const money = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, " ");

/** The customer's last purchases (F43): where, when, what, the receipt and until when it can go back. */
export function purchasesMessage(list: Purchase[], lang: Lang): string {
  if (!list.length) return esc(t(lang, "purchasesNone"));
  const lines = [`<b>${esc(t(lang, "purchases"))}</b>`];
  for (const p of list) {
    lines.push("", `<b>${esc(pick(p.store.name, lang))}</b> — ${esc(t(lang, "sum", { sum: money(p.totalUzs) }))}`);
    // A Telegram message holds 4096 characters: at most 4 lines per purchase.
    for (const i of p.items.slice(0, 4)) lines.push(esc(`• ${i.title}${i.variantLabel ? ` (${i.variantLabel})` : ""} × ${i.qty}`.slice(0, 80)));
    if (p.items.length > 4) lines.push(`… +${p.items.length - 4}`);
    const facts = [tashkentDate(p.createdAt), t(lang, "receipt", { n: p.receipt })];
    if (p.refundedUzs > 0) facts.push(t(lang, "refunded", { sum: money(p.refundedUzs) }));
    if (p.returnUntil) facts.push(t(lang, "returnUntil", { date: tashkentDate(p.returnUntil) }));
    lines.push(esc(facts.join(" · ")));
  }
  return lines.join("\n");
}

export function tenantMessage(tn: Tenant, lang: Lang): string {
  const s = tn.store;
  const status = t(lang, s.status === "published" ? "statusPublished" : s.status === "hidden" ? "statusHidden" : "statusDraft");
  const lines = [
    `<b>${esc(t(lang, "myStore", { name: pick(s.name, lang) }))}</b>`,
    esc(t(lang, "status", { status })),
    esc(t(lang, "completeness", { n: s.completeness })),
  ];
  if (s.hours) lines.push(esc(t(lang, "hours", s.hours)));
  if (s.phone) lines.push(esc(t(lang, "phone", { phone: s.phone })));
  lines.push("");
  if (tn.promotions === null) lines.push(esc(t(lang, "promoNoRight")));
  else if (!tn.promotions.length) lines.push(esc(t(lang, "myPromosNone")));
  else {
    lines.push(esc(t(lang, "myPromos")));
    for (const p of tn.promotions) {
      const key = `promoStatus_${p.status}` as Key;
      const st = key in TEXTS.uz ? t(lang, key) : p.status;
      lines.push(`• ${esc(pick(p.title, lang))} — ${esc(st)}, ${esc(t(lang, "until", { date: tashkentDate(p.endsAt) }))}`);
    }
  }
  lines.push("", esc(t(lang, "editInCabinet")));
  return lines.join("\n");
}

const MENU: Key[] = ["menuSearch", "menuPromos", "menuPurchases", "menuAddress", "menuContact", "menuSite", "menuLang"];

export function mainMenu(lang: Lang): Keyboard {
  return new Keyboard()
    .text(t(lang, "menuSearch"))
    .text(t(lang, "menuPromos"))
    .row()
    .text(t(lang, "menuPurchases"))
    .row()
    .text(t(lang, "menuAddress"))
    .text(t(lang, "menuContact"))
    .row()
    .text(t(lang, "menuSite"))
    .text(t(lang, "menuLang"))
    .resized()
    .persistent();
}

/** Which menu button a text is, in any language (the keyboard may be from before a language change). */
export function menuKey(text: string): Key | null {
  for (const key of MENU) for (const lang of LANGS) if (TEXTS[lang][key] === text) return key;
  return null;
}

export type BotDeps = { config: Pick<Config, "token" | "siteOrigin" | "mall">; api: WebApi; langs?: LangStore; botInfo?: BotConfig<Context>["botInfo"] };

export function createBot({ config, api, langs = new LangStore(), botInfo }: BotDeps): Bot {
  const bot = new Bot(config.token, botInfo ? { botInfo } : undefined);
  const html = { parse_mode: "HTML" as const, link_preview_options: { is_disabled: true } };
  const langOf = (ctx: Context): Lang => langs.get(ctx.chat?.id ?? ctx.from?.id ?? 0, ctx.from?.language_code);
  const tgOf = (ctx: Context): number => ctx.from?.id ?? 0;

  /** Runs one answer; the web app being down or limiting becomes a polite message. */
  const guarded = (fn: (ctx: Context, lang: Lang) => Promise<unknown>) => async (ctx: Context) => {
    const lang = langOf(ctx);
    try {
      await fn(ctx, lang);
    } catch (e) {
      if (!(e instanceof WebApiError) && !(e instanceof Error && e.name === "TimeoutError") && !(e instanceof TypeError)) throw e;
      console.error("bot: internal API", e instanceof WebApiError ? e.status : e.message);
      await ctx.reply(t(lang, e instanceof WebApiError && e.status === 429 ? "tooMany" : "busy"));
    }
  };

  const sendStore = async (ctx: Context, lang: Lang, slug: string) => {
    const store = await api.store(tgOf(ctx), slug);
    if (!store) return ctx.reply(t(lang, "storeMissing"), { reply_markup: mainMenu(lang) });
    const { text, keyboard } = storeCardMessage(store, lang, linksFor(config.siteOrigin, lang));
    return ctx.reply(text, { ...html, reply_markup: keyboard });
  };

  const search = async (ctx: Context, lang: Lang, q: string) => {
    const { total, stores } = await api.searchStores(tgOf(ctx), q);
    if (!total) return ctx.reply(t(lang, "notFound"));
    if (total === 1 && stores[0]) return sendStore(ctx, lang, stores[0].slug);
    const kb = new InlineKeyboard();
    const links = linksFor(config.siteOrigin, lang);
    for (const s of stores) {
      const label = `${pick(s.name, lang)}${s.unit ? ` · ${s.unit}` : ""}`.slice(0, 60);
      // callback_data is at most 64 bytes: a very long slug opens the site page instead.
      if (`store:${s.slug}`.length <= 64) kb.text(label, `store:${s.slug}`).row();
      else kb.url(label, links.store(s.slug)).row();
    }
    return ctx.reply(t(lang, total > stores.length ? "foundMore" : "found", { count: total, shown: stores.length }), { reply_markup: kb });
  };

  const chooseLang = (ctx: Context, lang: Lang) => {
    const kb = new InlineKeyboard();
    for (const l of LANGS) kb.text(TEXTS[l].langName, `lang:${l}`);
    return ctx.reply(t(lang, "chooseLang"), { reply_markup: kb });
  };

  /** Tenant data and link codes only in a private chat, never in a group (review 2026-12-20). */
  const privateOnly = (ctx: Context, lang: Lang) => {
    if (ctx.chat?.type === "private") return true;
    void ctx.reply(t(lang, "privateOnly"));
    return false;
  };

  const myStore = async (ctx: Context, lang: Lang) => {
    if (!privateOnly(ctx, lang)) return;
    const r = await api.me(tgOf(ctx));
    if (!r.ok) return ctx.reply(t(lang, r.error));
    return ctx.reply(tenantMessage(r.tenant, lang), html);
  };

  const myPurchases = async (ctx: Context, lang: Lang) => {
    if (!privateOnly(ctx, lang)) return;
    const links = linksFor(config.siteOrigin, lang);
    const list = await api.purchases(tgOf(ctx));
    const reply_markup = new InlineKeyboard().url(t(lang, "btnPurchases"), links.purchases);
    return ctx.reply(list ? purchasesMessage(list, lang) : esc(t(lang, "purchasesLink")), { ...html, reply_markup });
  };

  bot.command(
    "start",
    guarded(async (ctx, lang) => {
      const p = parseStart(typeof ctx.match === "string" ? ctx.match : "");
      const links = linksFor(config.siteOrigin, lang);
      if (p.kind === "store") {
        await ctx.reply(t(lang, "welcome"), { reply_markup: mainMenu(lang) });
        return sendStore(ctx, lang, p.slug);
      }
      if (p.kind === "qr") {
        const point = await api.qr(tgOf(ctx), p.code);
        const kb = new InlineKeyboard().url(t(lang, "btnOpenMap"), point ? links.here(point.zoneKey, point.code) : links.map);
        await ctx.reply(t(lang, "welcome"), { reply_markup: mainMenu(lang) });
        return ctx.reply(point ? t(lang, "qrHere", { label: pick(point.label, lang) }) : t(lang, "qrUnknown"), { reply_markup: kb });
      }
      if (p.kind === "link") {
        if (!privateOnly(ctx, lang)) return;
        const ok = await api.link(tgOf(ctx), p.code);
        return ctx.reply(t(lang, ok ? "linked" : "linkInvalid"), { reply_markup: mainMenu(lang) });
      }
      if (p.kind === "me") {
        if (!privateOnly(ctx, lang)) return;
        const ok = await api.linkCustomer(tgOf(ctx), p.code);
        return ctx.reply(t(lang, ok ? "customerLinked" : "customerLinkInvalid"), { reply_markup: mainMenu(lang) });
      }
      return ctx.reply(t(lang, "welcome"), { reply_markup: mainMenu(lang) });
    }),
  );
  bot.command("xaridlar", guarded(myPurchases));
  bot.command("lang", guarded(chooseLang));
  bot.command("mystore", guarded(myStore));
  bot.command(
    "unlink",
    guarded(async (ctx, lang) => {
      if (!privateOnly(ctx, lang)) return;
      // One Telegram user may be a store's and a customer's at once: both end.
      const store = await api.unlink(tgOf(ctx));
      const customer = await api.unlinkCustomer(tgOf(ctx));
      return ctx.reply(t(lang, store || customer ? "unlinked" : "notLinked"));
    }),
  );
  bot.command(
    "link",
    guarded(async (ctx, lang) => {
      if (!privateOnly(ctx, lang)) return;
      const code = (typeof ctx.match === "string" ? ctx.match : "").trim();
      const ok = /^[A-Za-z0-9_-]{24}$/.test(code) && (await api.link(tgOf(ctx), code));
      return ctx.reply(t(lang, ok ? "linked" : "linkInvalid"));
    }),
  );

  bot.callbackQuery(/^lang:(uz|cy|ru)$/, async (ctx) => {
    const lang = ctx.match[1] as Lang;
    langs.set(ctx.chat?.id ?? ctx.from.id, lang);
    await ctx.answerCallbackQuery();
    await ctx.reply(t(lang, "welcome"), { reply_markup: mainMenu(lang) });
  });
  bot.callbackQuery(
    /^store:([a-z0-9-]{1,64})$/,
    guarded(async (ctx, lang) => {
      await ctx.answerCallbackQuery();
      return sendStore(ctx, lang, String(ctx.match?.[1] ?? ""));
    }),
  );

  bot.on(
    "message:text",
    guarded(async (ctx, lang) => {
      const text = ctx.message?.text ?? "";
      if (text.startsWith("/")) return; // an unknown command: no search for it
      const links = linksFor(config.siteOrigin, lang);
      switch (menuKey(text)) {
        case "menuSearch":
          return ctx.reply(t(lang, "askSearch"));
        case "menuPromos": {
          const { text: msg, keyboard } = promotionsMessage(await api.promotions(tgOf(ctx)), lang, links);
          return ctx.reply(msg, { ...html, reply_markup: keyboard });
        }
        case "menuPurchases":
          return myPurchases(ctx, lang);
        case "menuAddress": {
          const { address, hours } = config.mall;
          const lines = [address && t(lang, "address", { address }), hours && t(lang, "mallHours", { hours })].filter(Boolean);
          return ctx.reply(lines.length ? lines.join("\n") : t(lang, "noInfo"), { reply_markup: new InlineKeyboard().url(t(lang, "btnOpenMap"), links.map) });
        }
        case "menuContact": {
          const lines = [t(lang, "contact"), config.mall.phone && t(lang, "mallPhone", { phone: config.mall.phone }), `${t(lang, "site")} ${links.home}`].filter(Boolean);
          return ctx.reply(lines.join("\n"), { link_preview_options: { is_disabled: true } });
        }
        case "menuSite":
          return ctx.reply(links.home, { reply_markup: new InlineKeyboard().url(t(lang, "btnOpenSite"), links.home) });
        case "menuLang":
          return chooseLang(ctx, lang);
        default:
          return search(ctx, lang, text.slice(0, 80));
      }
    }),
  );

  bot.catch((err) => console.error("bot: update failed", err.error));
  return bot;
}
