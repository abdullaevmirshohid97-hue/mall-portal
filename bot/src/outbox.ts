// Promo messages (F33): the web app decides who gets what; the bot only fetches
// the next few, sends them and reports back with the next call.
import { InlineKeyboard, type Bot } from "grammy";
import type { WebApi } from "./api.js";
import { TEXTS } from "./i18n.js";

/** Telegram allows about 30 messages a second to different people; stay far below. */
const GAP_MS = 100;

export type Outbox = { tick: () => Promise<number> };

export function createOutbox(bot: Bot, api: Pick<WebApi, "outbox">, gapMs = GAP_MS): Outbox {
  // Kept until the web app has heard about them, also when a call fails.
  let done: { id: string; ok: boolean }[] = [];
  let busy = false;
  return {
    async tick() {
      if (busy) return 0; // the last round is still sending
      busy = true;
      try {
        const reported = done;
        const messages = await api.outbox(reported);
        done = done.slice(reported.length);
        for (const m of messages) {
          let ok = true;
          try {
            await bot.api.sendMessage(Number(m.tg), m.text, { link_preview_options: { is_disabled: true }, reply_markup: new InlineKeyboard().url(TEXTS.uz.btnUnsubscribe, m.unsubscribe) });
          } catch (e) {
            // Blocked the bot, deleted account...: failed, and never tried again.
            ok = false;
            console.error("bot: promo message not delivered", e instanceof Error ? e.message : e);
          }
          done.push({ id: m.id, ok });
          await new Promise((r) => setTimeout(r, gapMs));
        }
        return messages.length;
      } finally {
        busy = false;
      }
    },
  };
}
