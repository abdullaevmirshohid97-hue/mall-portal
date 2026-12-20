"use client";
// The invited person's form (Stage 4 E3). Opening the page changed nothing; this
// button creates the account. Then: sign in and turn on 2FA.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { PASSWORD_MAX, PASSWORD_MIN } from "@/lib/invite";
import { acceptInvitationAction, type InviteFormState } from "@/server/invite-actions";
import { Field, FormMessage, SubmitButton, inputClass, useErrorText } from "@/components/admin/fields";

export function AcceptInviteForm({ token, locale, email }: { token: string; locale: string; email: string }) {
  const t = useTranslations("staff.accept");
  const errorText = useErrorText();
  const [state, action] = useActionState<InviteFormState, FormData>(acceptInvitationAction, { attempt: 0 });
  const e = state.errors ?? {};
  return (
    <form action={action} className="grid gap-4" noValidate>
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="locale" value={locale} />
      {/* Lets password managers save the new password for the right account. */}
      <input type="email" name="username" value={email} autoComplete="username" readOnly hidden />
      <FormMessage errors={state.errors} savedText="" />
      <Field name="password" label={t("password")} hint={t("passwordHint", { min: PASSWORD_MIN })} error={errorText(e.password)}>
        {(p) => <input {...p} name="password" type="password" minLength={PASSWORD_MIN} maxLength={PASSWORD_MAX} autoComplete="new-password" required className={inputClass} />}
      </Field>
      <Field name="confirm" label={t("confirm")} error={errorText(e.confirm)}>
        {(p) => <input {...p} name="confirm" type="password" maxLength={PASSWORD_MAX} autoComplete="new-password" required className={inputClass} />}
      </Field>
      <SubmitButton label={t("submit")} pendingLabel={t("submitting")} />
    </form>
  );
}
