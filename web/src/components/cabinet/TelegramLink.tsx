"use client";
// Cabinet "Telegram bot" card (Stage 6 D): a one-time link that opens the bot
// and connects this account; shown once, 15 minutes.
import { useActionState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { telegramLinkAction, unlinkTelegramAction, type LinkState } from "@/server/bot-actions";

export function TelegramLink({ linkedAt, telegramId, botReady }: { linkedAt: string | null; telegramId: string | null; botReady: boolean }) {
  const t = useTranslations("cabinet.telegramBot");
  const [state, action, pending] = useActionState<LinkState>(telegramLinkAction, { attempt: 0 });
  const [unlinking, start] = useTransition();
  return (
    <div className="mt-10 grid gap-4 rounded-2xl border border-ink/10 p-6" data-telegram-link>
      <h2 className="text-lg font-semibold">{t("title")}</h2>
      <p className="text-sm text-ink/70">{t("lead")}</p>
      {linkedAt && (
        <p className="rounded border border-mint/40 bg-mint/15 p-3 text-sm" data-linked>
          {t("linked", { date: linkedAt.slice(0, 10), id: telegramId ?? "" })}
        </p>
      )}
      {!botReady ? (
        <p className="text-sm text-ink/60">{t("noBot")}</p>
      ) : (
        <form action={action} className="flex flex-wrap gap-3">
          <button type="submit" className="btn btn-primary" disabled={pending}>
            {linkedAt ? t("relink") : t("link")}
          </button>
          {linkedAt && (
            <button type="button" className="btn" disabled={unlinking} onClick={() => start(() => unlinkTelegramAction())}>
              {t("unlink")}
            </button>
          )}
        </form>
      )}
      {state.link && (
        <div className="grid gap-2 rounded-xl bg-ink/5 p-4 text-sm">
          <a href={state.link} target="_blank" rel="noreferrer" className="font-semibold break-all text-ink underline" data-link-url>
            {state.link}
          </a>
          <span className="text-ink/60">{t("expires", { time: new Date(state.expiresAt ?? "").toLocaleTimeString("uz-UZ", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tashkent" }) })}</span>
        </div>
      )}
      {state.error && (
        <p role="alert" className="text-sm font-semibold text-coral-ink">
          {t(`errors.${state.error}`)}
        </p>
      )}
    </div>
  );
}
