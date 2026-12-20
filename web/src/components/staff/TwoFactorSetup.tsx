"use client";
import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import QRCode from "qrcode";
import { authClient, errorKey } from "@/lib/auth-client";

const input =
  "mt-1 w-full rounded border border-ink/20 bg-surface px-3 py-2 outline-none focus:border-sky focus:ring-2 focus:ring-sky/30";
const button = "rounded-full bg-primary px-4 py-2.5 font-semibold text-on-primary hover:opacity-90 disabled:opacity-60";

type Setup = { qr: string; secret: string; backupCodes: string[] };

export function TwoFactorSetup({ locale }: { locale: string }) {
  const t = useTranslations("auth");
  const [setup, setSetup] = useState<Setup | null>(null);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onEnable(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = String(new FormData(event.currentTarget).get("password"));
    setBusy(true);
    setError(null);
    const { data, error } = await authClient().twoFactor.enable({ password });
    if (error || !data || !("totpURI" in data)) {
      setBusy(false);
      return setError(t(errorKey(error?.status, "invalid")));
    }
    const secret = new URL(data.totpURI).searchParams.get("secret") ?? "";
    const qr = await QRCode.toDataURL(data.totpURI, { margin: 1, width: 200 });
    setSetup({ qr, secret, backupCodes: data.backupCodes });
    setBusy(false);
  }

  async function onConfirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget).get("code")).trim();
    setBusy(true);
    setError(null);
    const { error } = await authClient().twoFactor.verifyTotp({ code });
    setBusy(false);
    if (error) return setError(t(errorKey(error.status, "badCode")));
    setDone(true);
  }

  if (done) {
    return (
      <div className="space-y-4">
        <p className="rounded border border-green-700/30 bg-green-50 p-4 text-green-900">{t("done")}</p>
        <a href={`/${locale}`} className={`${button} inline-block`}>{t("toHome")}</a>
      </div>
    );
  }

  if (!setup) {
    return (
      <form onSubmit={onEnable} className="max-w-sm space-y-4">
        <label className="block text-sm font-medium">
          {t("enableStep")}
          <input name="password" type="password" required autoComplete="current-password" className={input} />
        </label>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <button disabled={busy} className={button}>{t("enable")}</button>
      </form>
    );
  }

  return (
    <div className="grid gap-8 md:grid-cols-2">
      <div className="space-y-3">
        <p className="text-sm font-medium">{t("scanStep")}</p>
        {/* eslint-disable-next-line @next/next/no-img-element -- data: URL generated in the browser */}
        <img src={setup.qr} alt="QR" width={200} height={200} className="rounded border border-ink/10 bg-white p-2" />
        <p className="text-xs text-ink/60">{t("manualKey")}</p>
        <code className="block break-all rounded bg-surface px-3 py-2 text-xs">{setup.secret}</code>
      </div>
      <div className="space-y-5">
        <div>
          <p className="text-sm font-medium">{t("backupStep")}</p>
          <ul className="mt-2 grid grid-cols-2 gap-1 rounded border border-ink/10 bg-surface p-3 font-mono text-sm">
            {setup.backupCodes.map((code) => <li key={code}>{code}</li>)}
          </ul>
        </div>
        <form onSubmit={onConfirm} className="space-y-3">
          <label className="block text-sm font-medium">
            {t("confirmStep")}
            <input name="code" required inputMode="numeric" pattern="[0-9]{6}" autoComplete="one-time-code" className={`${input} tracking-[0.3em]`} />
          </label>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <button disabled={busy} className={button}>{t("finish")}</button>
        </form>
      </div>
    </div>
  );
}
