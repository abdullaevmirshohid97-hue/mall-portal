"use server";
// Cabinet: connect the store account to the Telegram bot (Stage 6 D). The
// account comes from the session; the code is shown once and works 15 minutes.
import { refresh } from "next/cache";
import { botUsername } from "@/lib/telegram";
import { getStaffSession } from "./auth";
import { newTelegramLinkCode, unlinkTelegramAccount } from "./bot";
import { takeToken } from "./rate-limit";

export type LinkState = { attempt: number; link?: string; expiresAt?: string; error?: "noBot" | "tooMany" | "unauthorized" };

/** Codes per account in 10 minutes: enough to retry, not to farm codes. */
const CODES_PER_10_MIN = 10;

export async function telegramLinkAction(prev: LinkState): Promise<LinkState> {
  const attempt = prev.attempt + 1;
  const session = await getStaffSession("cabinet");
  if (!session) return { attempt, error: "unauthorized" };
  const bot = botUsername(process.env.TELEGRAM_BOT_USERNAME);
  if (!bot) return { attempt, error: "noBot" };
  if (!takeToken(`tg-link:${session.userId}`, CODES_PER_10_MIN, 10 * 60_000)) return { attempt, error: "tooMany" };
  const { code, expiresAt } = await newTelegramLinkCode(session.userId);
  return { attempt, link: `https://t.me/${bot}?start=link-${code}`, expiresAt: expiresAt.toISOString() };
}

export async function unlinkTelegramAction(): Promise<void> {
  const session = await getStaffSession("cabinet");
  if (!session) return;
  await unlinkTelegramAccount(session.userId);
  refresh();
}
