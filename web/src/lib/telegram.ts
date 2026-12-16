// "Open in Telegram" (F7, pulled into Stage 3): a t.me deep link to the mall's
// bot. The bot itself comes in Stage 6 and answers /start store-<slug> with the
// store card. Until TELEGRAM_BOT_USERNAME is set the button stays hidden.

// Telegram: 5–32 chars, Latin letters, digits and _, starts with a letter;
// a bot's username must end in "bot".
const BOT_USERNAME = /^[A-Za-z][A-Za-z0-9_]{1,28}bot$/i;
// /start payload: up to 64 chars of A-Z a-z 0-9 _ -.
const START_PAYLOAD = /^[A-Za-z0-9_-]{1,64}$/;

/** The bot's username without "@", or null if it is missing or not a valid bot name. */
export function botUsername(raw: string | undefined | null): string | null {
  const name = raw?.trim().replace(/^@/, "") ?? "";
  return BOT_USERNAME.test(name) ? name : null;
}

/** https://t.me/<bot>?start=store-<slug>; without the payload if the slug does not fit it. */
export function telegramStoreLink(bot: string, storeSlug: string): string {
  const u = new URL(`https://t.me/${bot}`);
  const payload = `store-${storeSlug}`;
  if (START_PAYLOAD.test(payload)) u.searchParams.set("start", payload);
  return u.toString();
}

/** https://t.me/<bot>?start=qr-<code>: the bot learns which sticker was scanned (Stage 6). */
export function telegramQrLink(bot: string, code: string): string {
  const u = new URL(`https://t.me/${bot}`);
  const payload = `qr-${code}`;
  if (START_PAYLOAD.test(payload)) u.searchParams.set("start", payload);
  return u.toString();
}
