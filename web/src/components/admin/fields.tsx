"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { useTranslations } from "next-intl";
import type { CardItem, FieldErrors } from "@/lib/catalog";

export const inputClass =
  "mt-1.5 w-full rounded-xl border border-ink/15 bg-surface px-3.5 py-2.5 text-[15px] outline-none transition focus:border-sky focus:ring-2 focus:ring-sky/25 disabled:opacity-70 aria-invalid:border-coral";

/** Translated message for an error code from the server (catalog.errors.*). */
export function useErrorText() {
  const t = useTranslations("catalog");
  return (code: string | undefined, missing?: CardItem[]) => {
    if (!code) return undefined;
    if (code === "publishMissing") {
      return t("errors.publishMissing", { fields: (missing ?? []).map((m) => t(`card.${m}`)).join(", ") });
    }
    return t.has(`errors.${code}`) ? t(`errors.${code}`) : t("errors.invalid");
  };
}

export function Field({
  name,
  label,
  hint,
  error,
  children,
}: {
  name: string;
  label: string;
  hint?: string;
  error?: string;
  children: (props: { id: string; "aria-invalid"?: true; "aria-describedby"?: string }) => ReactNode;
}) {
  const id = `f-${name.replace(/\W/g, "-")}`;
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-err` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div>
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      {children({ id, "aria-invalid": error ? true : undefined, "aria-describedby": describedBy })}
      {hint && !error && (
        <p id={`${id}-hint`} className="mt-1 text-xs text-ink-3">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-err`} className="mt-1 text-xs font-semibold text-coral-ink">
          {error}
        </p>
      )}
    </div>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="rounded-[10px] border border-line bg-surface p-5 sm:p-6">
      <legend className="sr-only">{title}</legend>
      <h2 className="mb-4 text-lg font-bold">{title}</h2>
      {children}
    </fieldset>
  );
}

/** The superadmin's fresh 2FA code (server/step-up.ts): needed for changes to who may do what. */
export function StepUpField({ error, compact = false }: { error?: string; compact?: boolean }) {
  const t = useTranslations("staff");
  const text = error ? (t.has(`stepUp.${error}`) ? t(`stepUp.${error}`) : t("stepUp.badCode")) : undefined;
  return (
    <label className={compact ? "grid gap-1 text-xs text-ink-2" : "grid max-w-48 gap-1 text-sm font-semibold"}>
      <span className={compact ? "sr-only" : undefined}>{t("stepUp.label")}</span>
      <input
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="\d{6}"
        maxLength={6}
        required
        placeholder={compact ? t("stepUp.label") : undefined}
        className={compact ? "w-28 rounded-lg border border-line bg-surface px-2 py-1.5 text-sm" : `${inputClass} font-normal`}
      />
      {text && (
        <span role="alert" className="text-xs font-semibold text-coral-ink">
          {text}
        </span>
      )}
    </label>
  );
}

export function SubmitButton({
  label,
  pendingLabel,
  danger = false,
}: {
  label: string;
  pendingLabel: string;
  danger?: boolean;
}) {
  const { pending } = useFormStatus();
  const look = danger ? "border border-coral/60 text-coral-ink hover:bg-coral/10" : "btn-primary";
  return (
    <button type="submit" className={`btn ${look}`} disabled={pending}>
      {pending ? pendingLabel : label}
    </button>
  );
}

/** Form-level message: saved (green) or an error not tied to one field (coral). */
export function FormMessage({ saved, errors, savedText }: { saved?: boolean; errors?: FieldErrors; savedText: string }) {
  const errorText = useErrorText();
  const formError = errors?._form;
  if (formError) {
    return (
      <p role="alert" className="rounded-xl bg-coral/10 px-4 py-3 text-sm font-semibold text-coral-ink">
        {errorText(formError)}
      </p>
    );
  }
  if (saved) {
    return (
      <p role="status" className="rounded-xl bg-mint/15 px-4 py-3 text-sm font-semibold text-ink">
        ✓ {savedText}
      </p>
    );
  }
  return null;
}
