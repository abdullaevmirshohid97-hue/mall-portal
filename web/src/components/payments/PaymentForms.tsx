"use client";
// Payment key forms (Stage 8): add a key (fields per provider), activate it,
// revoke it, start a test payment. Key changes ask for a fresh 2FA code.

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import {
  fiscalAction,
  activateKeyAction,
  addKeyAction,
  mallRevokeKeyAction,
  revokeKeyAction,
  startTestAction,
  type PayFormState,
} from "@/server/payment-actions";
import { Field, inputClass } from "@/components/admin/fields";

function useErr() {
  const t = useTranslations("payments");
  return (code: string | undefined) => (code ? (t.has(`errors.${code}`) ? t(`errors.${code}`) : t("errors.invalid")) : undefined);
}

function Message({ state, savedText }: { state: PayFormState; savedText: string }) {
  const err = useErr();
  if (state.errors?._form) {
    return (
      <p role="alert" className="rounded-xl bg-coral/10 px-4 py-3 text-sm font-semibold text-coral-ink">
        {err(state.errors._form)}
      </p>
    );
  }
  if (state.saved) {
    return (
      <p role="status" className="rounded-xl bg-mint/15 px-4 py-3 text-sm font-semibold">
        ✓ {savedText}
      </p>
    );
  }
  return null;
}

function CodeField({ error }: { error?: string }) {
  const t = useTranslations("payments");
  return (
    <Field name="code" label={t("field.code")} hint={t("field.codeHint")} error={error}>
      {(p) => <input {...p} name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} className={`${inputClass} font-mono tracking-widest`} />}
    </Field>
  );
}

export function AddKeyForm({ providers, disabled }: { providers: readonly string[]; disabled?: boolean }) {
  const t = useTranslations("payments");
  const err = useErr();
  const [state, action, pending] = useActionState<PayFormState, FormData>(addKeyAction, { attempt: 0 });
  const v = state.values ?? {};
  const e = state.errors ?? {};
  const [provider, setProvider] = useState(v.provider || providers[0]);
  const secretInput = (name: string, label: string, hint?: string) => (
    <Field name={name} label={label} hint={hint} error={err(e[name])}>
      {(p) => <input {...p} name={name} type="password" autoComplete="off" spellCheck={false} maxLength={128} className={`${inputClass} font-mono`} />}
    </Field>
  );
  const plain = (name: string, label: string, hint?: string) => (
    <Field name={name} label={label} hint={hint} error={err(e[name])}>
      {(p) => <input {...p} name={name} defaultValue={v[name] ?? ""} autoComplete="off" spellCheck={false} maxLength={64} className={`${inputClass} font-mono`} />}
    </Field>
  );
  return (
    <form action={action} key={state.attempt} className="grid gap-4" data-pay-add noValidate>
      <Message state={state} savedText={t("added")} />
      <fieldset disabled={disabled || pending} className="grid gap-4">
        <Field name="provider" label={t("field.provider")} error={err(e.provider)}>
          {(p) => (
            <select {...p} name="provider" value={provider} onChange={(ev) => setProvider(ev.target.value)} className={inputClass}>
              {providers.map((x) => (
                <option key={x} value={x}>
                  {t(`provider.${x}`)}
                </option>
              ))}
            </select>
          )}
        </Field>
        {provider === "payme" && (
          <div className="grid gap-4 sm:grid-cols-2">
            {plain("merchantId", t("field.paymeMerchant"), t("field.paymeMerchantHint"))}
            {secretInput("secret", t("field.paymeKey"), t("field.secretHint"))}
          </div>
        )}
        {provider === "click" && (
          <div className="grid gap-4 sm:grid-cols-2">
            {plain("serviceId", t("field.clickService"))}
            {plain("merchantId", t("field.clickMerchant"))}
            {plain("merchantUserId", t("field.clickMerchantUser"))}
            {secretInput("secret", t("field.clickSecret"), t("field.secretHint"))}
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input type="checkbox" name="visaMastercard" defaultChecked={v.visaMastercard === "on"} className="size-4" />
              {t("field.clickVisa")}
            </label>
          </div>
        )}
        {provider === "atmos" && (
          <div className="grid gap-4 sm:grid-cols-3">
            {plain("storeId", t("field.atmosStore"))}
            {secretInput("consumerKey", t("field.atmosKey"))}
            {secretInput("consumerSecret", t("field.atmosSecret"), t("field.secretHint"))}
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-[200px_1fr] sm:items-end">
          <CodeField error={err(e.code)} />
          <button type="submit" className="btn btn-primary justify-self-start">
            {pending ? t("saving") : t("add")}
          </button>
        </div>
      </fieldset>
    </form>
  );
}

export function TestPaymentButton({ provider, locale, disabled }: { provider: string; locale: string; disabled?: boolean }) {
  const t = useTranslations("payments");
  const [state, action, pending] = useActionState<PayFormState, FormData>(startTestAction, { attempt: 0 });
  return (
    <form action={action} className="grid gap-2" data-pay-test={provider}>
      <Message state={state} savedText="" />
      <input type="hidden" name="provider" value={provider} />
      <input type="hidden" name="locale" value={locale} />
      <button type="submit" className="btn btn-sm justify-self-start" disabled={disabled || pending}>
        {pending ? t("opening") : t("testPay")}
      </button>
    </form>
  );
}

export function ActivateKeyForm({ id, disabled }: { id: string; disabled?: boolean }) {
  const t = useTranslations("payments");
  const err = useErr();
  const [state, action, pending] = useActionState<PayFormState, FormData>(activateKeyAction, { attempt: 0 });
  return (
    <form action={action} key={state.attempt} className="grid gap-3" data-pay-activate>
      <Message state={state} savedText={t("activated")} />
      <input type="hidden" name="id" value={id} />
      <div className="grid gap-3 sm:grid-cols-[200px_auto] sm:items-end">
        <CodeField error={err(state.errors?.code)} />
        <button type="submit" className="btn btn-primary btn-sm justify-self-start" disabled={disabled || pending}>
          {t("activate")}
        </button>
      </div>
    </form>
  );
}

export function RevokeKeyForm({ id, area = "cabinet" }: { id: string; area?: "cabinet" | "admin" }) {
  const t = useTranslations("payments");
  const err = useErr();
  const [state, action, pending] = useActionState<PayFormState, FormData>(area === "admin" ? mallRevokeKeyAction : revokeKeyAction, { attempt: 0 });
  return (
    <details className="rounded-[10px] border border-coral/30 p-3" data-pay-revoke>
      <summary className="cursor-pointer text-sm font-semibold text-coral-ink">{t("revoke")}</summary>
      <form action={action} key={state.attempt} className="mt-3 grid gap-3">
        <Message state={state} savedText={t("revoked")} />
        <p className="text-sm text-ink-2">{t("revokeHint")}</p>
        <input type="hidden" name="id" value={id} />
        <Field name="reason" label={t("field.reason")} error={err(state.errors?.reason)}>
          {(p) => <input {...p} name="reason" defaultValue={state.values?.reason ?? ""} maxLength={300} className={inputClass} />}
        </Field>
        <div className="grid gap-3 sm:grid-cols-[200px_auto] sm:items-end">
          <CodeField error={err(state.errors?.code)} />
          <button type="submit" className="btn btn-sm justify-self-start border-coral text-coral-ink" disabled={pending}>
            {t("revokeNow")}
          </button>
        </div>
      </form>
    </details>
  );
}

export function CopyField({ value, label }: { value: string; label: string }) {
  const t = useTranslations("payments");
  const [copied, setCopied] = useState(false);
  return (
    <div className="grid gap-1">
      <span className="text-xs font-semibold text-ink-3">{label}</span>
      <div className="flex gap-2">
        <input readOnly value={value} className={`${inputClass} font-mono text-xs`} onFocus={(e) => e.currentTarget.select()} />
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => {
            void navigator.clipboard?.writeText(value).then(() => setCopied(true));
          }}
        >
          {copied ? t("copied") : t("copy")}
        </button>
      </div>
    </div>
  );
}

/** Mall: a stuck receipt — "send again" (Click) or "the store printed it" (manual). */
export function FiscalRowActions({ id, canRetry }: { id: string; canRetry: boolean }) {
  const t = useTranslations("payments");
  const [s, act, busy] = useActionState(fiscalAction, { attempt: 0 } as PayFormState);
  return (
    <form action={act} className="flex flex-wrap gap-2" data-fiscal-actions>
      <input type="hidden" name="id" value={id} />
      {canRetry && (
        <button name="op" value="retry" disabled={busy} className="rounded-full bg-primary px-3 py-1 text-xs font-bold text-on-primary disabled:opacity-50">
          {t("fiscal.retry")}
        </button>
      )}
      <button name="op" value="manual" disabled={busy} className="rounded-full bg-ink/8 px-3 py-1 text-xs font-bold disabled:opacity-50">
        {t("fiscal.manual")}
      </button>
      {s.saved && <span className="text-xs text-success">✓</span>}
      {s.errors?._form && <span className="text-xs text-coral-ink">{t("fiscal.failed")}</span>}
    </form>
  );
}
