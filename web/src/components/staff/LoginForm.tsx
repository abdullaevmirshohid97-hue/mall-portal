"use client";
import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { authClient, errorKey } from "@/lib/auth-client";

type Step = "password" | "totp" | "backup";

const input =
  "mt-1 w-full rounded border border-ink/20 bg-surface px-3 py-2 outline-none focus:border-sky focus:ring-2 focus:ring-sky/30";
const button =
  "w-full rounded-full bg-primary px-4 py-2.5 font-semibold text-on-primary hover:opacity-90 disabled:opacity-60";

export function LoginForm({ locale }: { locale: string }) {
  const t = useTranslations("auth");
  const [step, setStep] = useState<Step>("password");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Full page load on purpose: the proxy and server pages re-read the new cookie.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  const goHome = () => window.location.assign(`/${locale}`);

  async function onPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    const { data, error } = await authClient().signIn.email({
      email: String(form.get("email")),
      password: String(form.get("password")),
    });
    setBusy(false);
    if (error) return setError(t(errorKey(error.status, "invalid")));
    if (data && "twoFactorRedirect" in data && data.twoFactorRedirect) return setStep("totp");
    goHome();
  }

  async function onCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget).get("code")).trim();
    setBusy(true);
    setError(null);
    const client = authClient().twoFactor;
    const { error } =
      step === "backup" ? await client.verifyBackupCode({ code }) : await client.verifyTotp({ code });
    setBusy(false);
    if (error) return setError(t(errorKey(error.status, "badCode")));
    goHome();
  }

  return (
    <div className="mx-auto w-full max-w-sm rounded-xl border border-ink/10 bg-surface p-8 shadow-sm">
      {step === "password" ? (
        <form onSubmit={onPassword} className="space-y-4">
          <h1 className="text-3xl font-extrabold tracking-tight">{t("loginTitle")}</h1>
          <label className="block text-sm">
            {t("email")}
            <input name="email" type="email" required autoComplete="username" className={input} />
          </label>
          <label className="block text-sm">
            {t("password")}
            <input name="password" type="password" required minLength={12} autoComplete="current-password" className={input} />
          </label>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <button disabled={busy} className={button}>{busy ? t("signingIn") : t("signIn")}</button>
          <p className="text-xs text-ink/60">{t("inviteOnly")}</p>
        </form>
      ) : (
        <form onSubmit={onCode} className="space-y-4" key={step}>
          <h1 className="text-3xl font-extrabold tracking-tight">{t("codeTitle")}</h1>
          <p className="text-sm text-ink/70">{step === "totp" ? t("codeHint") : t("backupHint")}</p>
          <label className="block text-sm">
            {t("code")}
            <input
              name="code"
              required
              autoFocus
              autoComplete="one-time-code"
              inputMode={step === "totp" ? "numeric" : "text"}
              pattern={step === "totp" ? "[0-9]{6}" : undefined}
              className={`${input} tracking-[0.3em]`}
            />
          </label>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <button disabled={busy} className={button}>{t("verify")}</button>
          <button
            type="button"
            onClick={() => { setError(null); setStep(step === "totp" ? "backup" : "totp"); }}
            className="w-full text-sm text-coral-ink underline-offset-4 hover:underline"
          >
            {step === "totp" ? t("useBackup") : t("useTotp")}
          </button>
        </form>
      )}
    </div>
  );
}
