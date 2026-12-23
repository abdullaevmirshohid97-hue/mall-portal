"use client";
// The SMS sign-in limits (1.1.0, #37): superadmin, with a 2FA code. 0 = no limit
// (not possible per phone: that limit protects one person from a flood of messages).
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import type { FormState } from "@/server/catalog-actions";
import type { SmsLimits } from "@/server/settings";
import { saveSmsLimitsAction } from "@/server/staff-actions";
import { Field, FormMessage, StepUpField, SubmitButton, inputClass, useErrorText } from "./fields";

const KEYS = ["otpPerPhone", "otpPerIp", "otpSite"] as const;

export function SmsLimitsForm({ limits }: { limits: SmsLimits }) {
  const t = useTranslations("staff.sms");
  const c = useTranslations("catalog");
  const errorText = useErrorText();
  const [state, action] = useActionState<FormState, FormData>(saveSmsLimitsAction, { attempt: 0 });
  const v = (state.values ?? limits) as Record<(typeof KEYS)[number], string | number>;
  return (
    <form action={action} key={state.attempt} className="grid gap-4" data-sms-limits>
      <FormMessage saved={state.saved} errors={state.errors} savedText={c("saved")} />
      <div className="grid gap-4 sm:grid-cols-3">
        {KEYS.map((k) => (
          <Field key={k} name={k} label={t(k)} hint={t(`${k}Hint`)} error={errorText(state.errors?.[k])}>
            {(p) => <input {...p} name={k} inputMode="numeric" required defaultValue={String(v[k] ?? "")} className={inputClass} />}
          </Field>
        ))}
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <StepUpField error={state.errors?.code} />
        <SubmitButton label={c("save")} pendingLabel={c("saving")} />
      </div>
    </form>
  );
}
