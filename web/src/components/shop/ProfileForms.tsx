"use client";
// The customer's own page (1.1.0): the one-time till code, the bot link, erasing the account.
import { useActionState, useEffect, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Field, inputClass } from "@/components/admin/fields";
import { customerTelegramAction, eraseMeAction, tillCodeAction, type EraseState, type TelegramState, type TillCodeState } from "@/server/customer-actions";
import { PickupQr } from "./OrderButtons";

function useErr() {
  const t = useTranslations("shop");
  return (code?: string) => (code ? (t.has(`errors.${code}`) ? t(`errors.${code}`) : t("errors.invalid")) : undefined);
}

export function TillCode() {
  const t = useTranslations("shop.profile");
  const err = useErr();
  const [s, set] = useState<TillCodeState>({});
  const [left, setLeft] = useState(0);
  const [busy, start] = useTransition();
  useEffect(() => {
    if (!s.expiresAt) return;
    const until = Date.parse(s.expiresAt);
    const id = setInterval(() => setLeft(Math.max(0, Math.round((until - Date.now()) / 1000))), 1000);
    return () => clearInterval(id);
  }, [s.expiresAt]);
  const show = () =>
    start(async () => {
      const r = await tillCodeAction();
      set(r);
      setLeft(r.expiresAt ? Math.max(0, Math.round((Date.parse(r.expiresAt) - Date.now()) / 1000)) : 0);
    });
  const live = Boolean(s.code) && left > 0;
  return (
    <div className="grid justify-items-start gap-3" data-till-code>
      {live && (
        <div className="grid justify-items-center gap-2 text-center">
          <PickupQr code={s.code!} alt={t("tillCode")} />
          <p className="font-mono text-3xl font-extrabold tracking-[0.2em] tabular-nums">{s.code}</p>
          <p className="text-xs text-ink-3">{t("codeLeft", { m: Math.floor(left / 60), s: String(left % 60).padStart(2, "0") })}</p>
        </div>
      )}
      <button type="button" disabled={busy} onClick={show} className="rounded-full bg-primary px-5 py-2.5 font-bold text-on-primary disabled:opacity-50">
        {t(live ? "newCode" : "showCode")}
      </button>
      {s.error && (
        <p role="alert" className="text-sm font-semibold text-coral-ink">
          {err(s.error)}
        </p>
      )}
    </div>
  );
}

export function TelegramConnect() {
  const t = useTranslations("shop.profile");
  const err = useErr();
  const [s, set] = useState<TelegramState>({});
  const [busy, start] = useTransition();
  return (
    <div className="grid justify-items-start gap-2">
      {s.link ? (
        <a href={s.link} target="_blank" rel="noopener noreferrer" className="rounded-full bg-primary px-5 py-2.5 font-bold text-on-primary">
          {t("openBot")}
        </a>
      ) : (
        <button type="button" disabled={busy} onClick={() => start(async () => set(await customerTelegramAction()))} className="rounded-full bg-primary px-5 py-2.5 font-bold text-on-primary disabled:opacity-50">
          {t("connectBot")}
        </button>
      )}
      {s.error && (
        <p role="alert" className="text-sm font-semibold text-coral-ink">
          {err(s.error)}
        </p>
      )}
    </div>
  );
}

export function EraseForm({ locale }: { locale: string }) {
  const t = useTranslations("shop.profile");
  const err = useErr();
  const [s, act, busy] = useActionState(eraseMeAction, { attempt: 0 } as EraseState);
  return (
    <details className="rounded-[14px] border border-coral/40 p-4" data-erase>
      <summary className="cursor-pointer font-semibold text-coral-ink">{t("erase")}</summary>
      <form action={act} className="mt-3 grid gap-3">
        <input type="hidden" name="locale" value={locale} />
        <p className="text-sm text-ink-2">{t("eraseIntro")}</p>
        <Field name="last4" label={t("last4")} error={err(s.errors?.last4)}>
          {(p) => <input {...p} name="last4" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} required autoComplete="off" className={`${inputClass} w-28 tabular-nums`} />}
        </Field>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="sure" required className="mt-1" />
          <span>{t("eraseSure")}</span>
        </label>
        {s.errors?._form && (
          <p role="alert" className="text-sm font-semibold text-coral-ink">
            {err(s.errors._form)}
          </p>
        )}
        <button disabled={busy} className="justify-self-start rounded-full border border-coral px-5 py-2 font-bold text-coral-ink disabled:opacity-50">
          {t("eraseButton")}
        </button>
      </form>
    </details>
  );
}
