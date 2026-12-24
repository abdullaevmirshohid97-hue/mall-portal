"use server";
// The customer's own page (1.1.0): the till code, the Telegram link, erasing the account.
// The customer comes from the site session only.
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import type { FieldErrors } from "@/lib/catalog";
import { isLocale } from "@/lib/routing";
import { botUsername } from "@/lib/telegram";
import { getCustomer, signOutCustomer } from "./customer-auth";
import { eraseCustomer, newCustomerTelegramCode, newTillCode, unlinkCustomerTelegram } from "./customer-rights";
import { takeToken } from "./rate-limit";

export type TillCodeState = { code?: string; expiresAt?: string; error?: "signIn" | "tooMany" };

export async function tillCodeAction(): Promise<TillCodeState> {
  const c = await getCustomer();
  if (!c) return { error: "signIn" };
  if (!takeToken(`till-code:${c.id}`, 10, 600_000)) return { error: "tooMany" };
  const { code, expiresAt } = await newTillCode(c);
  return { code, expiresAt: expiresAt.toISOString() };
}

export type TelegramState = { link?: string; error?: "signIn" | "tooMany" | "noBot" };

export async function customerTelegramAction(): Promise<TelegramState> {
  const c = await getCustomer();
  if (!c) return { error: "signIn" };
  const bot = botUsername(process.env.TELEGRAM_BOT_USERNAME);
  if (!bot) return { error: "noBot" };
  if (!takeToken(`customer-tg:${c.id}`, 10, 600_000)) return { error: "tooMany" };
  return { link: `https://t.me/${bot}?start=me-${await newCustomerTelegramCode(c)}` };
}

export async function customerTelegramUnlinkAction(): Promise<void> {
  const c = await getCustomer();
  if (!c) return;
  await unlinkCustomerTelegram(c);
  refresh();
}

export type EraseState = { attempt: number; errors?: FieldErrors };

export async function eraseMeAction(prev: EraseState, fd: FormData): Promise<EraseState> {
  const attempt = prev.attempt + 1;
  const c = await getCustomer();
  if (!c) return { attempt, errors: { _form: "signIn" } };
  if (!takeToken(`erase:${c.id}`, 5, 600_000)) return { attempt, errors: { _form: "tooMany" } };
  if (fd.get("sure") !== "on") return { attempt, errors: { _form: "eraseSure" } };
  const r = await eraseCustomer(c, fd.get("last4"));
  if (!r.ok) return { attempt, errors: { [r.error === "phone4" ? "last4" : "_form"]: r.error } };
  await signOutCustomer(); // the session row is gone already; this removes the cookie
  const locale = fd.get("locale");
  redirect(`/${typeof locale === "string" && isLocale(locale) ? locale : "uz"}`);
}
