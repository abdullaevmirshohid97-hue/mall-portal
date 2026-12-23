"use client";
// "Xodimni taklif qilish" (Stage 4 E3): name, email and role -> a one-time link,
// shown once with a copy button. The superadmin sends it by any channel.
import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import type { Locale } from "@/lib/routing";
import { createInvitationAction, revokeInvitationAction, type InviteFormState } from "@/server/invite-actions";
import { Field, FormMessage, StepUpField, SubmitButton, inputClass, useErrorText } from "./fields";

export function InviteForm({ locale, roles }: { locale: Locale; roles: { id: string; name: string }[] }) {
  const t = useTranslations("staff.invite");
  const c = useTranslations("catalog");
  const errorText = useErrorText();
  const [state, action] = useActionState<InviteFormState, FormData>(createInvitationAction, { attempt: 0 });
  const v = (state.values ?? {}) as { email?: string; name?: string; roleId?: string };
  const e = state.errors ?? {};

  return (
    <div className="grid gap-4">
      {state.link && <InviteLink link={state.link} email={state.email ?? ""} />}
      <form action={action} key={state.attempt} className="grid gap-4" noValidate>
        <input type="hidden" name="locale" value={locale} />
        <FormMessage errors={state.errors} savedText="" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field name="name" label={t("name")} error={errorText(e.name)}>
            {(p) => <input {...p} name="name" defaultValue={v.name ?? ""} maxLength={120} autoComplete="off" className={inputClass} />}
          </Field>
          <Field name="email" label={t("email")} error={errorText(e.email)}>
            {(p) => <input {...p} name="email" type="email" defaultValue={v.email ?? ""} maxLength={254} autoComplete="off" className={inputClass} />}
          </Field>
        </div>
        <Field name="roleId" label={t("role")} error={errorText(e.roleId)}>
          {(p) => (
            <select {...p} name="roleId" defaultValue={v.roleId ?? roles[0]?.id} className={inputClass}>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        <p className="text-xs text-ink-3">{t("hint")}</p>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <StepUpField error={e.code} />
          <SubmitButton label={t("create")} pendingLabel={c("saving")} />
        </div>
      </form>
    </div>
  );
}

function InviteLink({ link, email }: { link: string; email: string }) {
  const t = useTranslations("staff.invite");
  const [copied, setCopied] = useState(false);
  return (
    <div role="status" className="grid gap-2 rounded-xl bg-mint/15 p-4 text-sm">
      <b>✓ {t("created", { email })}</b>
      <span className="flex gap-2">
        <input readOnly value={link} aria-label={t("link")} data-invite-link onFocus={(e) => e.currentTarget.select()} className={`${inputClass} mt-0 font-mono text-xs`} />
        <button
          type="button"
          className="btn btn-primary shrink-0"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(link);
              setCopied(true);
            } catch {
              // No clipboard permission (old browser, plain http): select the text for Ctrl+C.
              document.querySelector<HTMLInputElement>("[data-invite-link]")?.select();
            }
          }}
        >
          {copied ? t("copied") : t("copy")}
        </button>
      </span>
      <span className="text-xs text-ink-2">{t("once")}</span>
    </div>
  );
}

export function RevokeInviteButton({ id }: { id: string }) {
  const t = useTranslations("staff.invite");
  const [state, action, pending] = useActionState<InviteFormState, FormData>(revokeInvitationAction, { attempt: 0 });
  return (
    <form action={action} className="grid gap-1">
      <input type="hidden" name="id" value={id} />
      <button type="submit" disabled={pending} className="rounded-lg border border-line-strong px-3 py-1.5 text-sm font-semibold hover:bg-ink/5 disabled:opacity-60">
        {t("revoke")}
      </button>
      <FormMessage errors={state.errors} savedText="" />
    </form>
  );
}
