"use client";
// Site sign-in by phone (Stage 10, F23): the number, then the 6-digit SMS code.
// No password; the session cookie is set by the server action.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Field, inputClass } from "@/components/admin/fields";
import { requestOtpAction, verifyOtpAction, type SiteFormState } from "@/server/order-actions";

export function LoginForm({ locale, next }: { locale: string; next: string }) {
  const t = useTranslations("shop");
  const [sent, send, sending] = useActionState(requestOtpAction, { attempt: 0 } as SiteFormState);
  const [checked, check, checking] = useActionState(verifyOtpAction, { attempt: 0 } as SiteFormState);
  const err = (code?: string) => (code ? (t.has(`errors.${code}`) ? t(`errors.${code}`) : t("errors.invalid")) : undefined);
  const phone = sent.phone ?? "";

  if (sent.step !== "code") {
    return (
      <form action={send} className="grid gap-4" data-login-phone>
        <input type="hidden" name="locale" value={locale} />
        <Field name="phone" label={t("phone")} hint={t("phoneHint")} error={err(sent.errors?.phone)}>
          {(p) => <input {...p} name="phone" type="tel" inputMode="tel" autoComplete="tel" required defaultValue={sent.values?.phone ?? "+998 "} className={inputClass} />}
        </Field>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="consent" required className="mt-1" />
          <span>{t("consent")}</span>
        </label>
        {sent.errors?.consent && <p className="text-xs font-semibold text-coral-ink">{t("errors.consent")}</p>}
        <button disabled={sending} className="rounded-full bg-primary px-5 py-2.5 font-bold text-on-primary disabled:opacity-50">
          {t("sendCode")}
        </button>
      </form>
    );
  }

  return (
    <div className="grid gap-4">
      <p role="status" className="rounded-xl bg-mint/15 px-4 py-3 text-sm">
        {t("codeSent", { phone })}
      </p>
      <form action={check} className="grid gap-4" data-login-code>
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="phone" value={phone} />
        <input type="hidden" name="next" value={next} />
        <Field name="code" label={t("code")} error={err(checked.errors?.code)}>
          {(p) => <input {...p} name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required autoFocus className={`${inputClass} tracking-[0.4em] tabular-nums`} />}
        </Field>
        <button disabled={checking} className="rounded-full bg-primary px-5 py-2.5 font-bold text-on-primary disabled:opacity-50">
          {t("signIn")}
        </button>
      </form>
      <form action={send}>
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="phone" value={phone} />
        <input type="hidden" name="consent" value="on" />
        <button disabled={sending} className="text-sm font-semibold text-sky underline-offset-4 hover:underline disabled:opacity-50">
          {t("resend")}
        </button>
        {sent.errors?.phone && <p className="mt-1 text-xs font-semibold text-coral-ink">{err(sent.errors.phone)}</p>}
      </form>
    </div>
  );
}
