"use client";
// Role builder form (Stage 4 E2, F48): a name in three languages and, for every admin
// section, none / view / edit. The server validates again (parseRoleInput).
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { TEXT_LOCALES, type LocalizedText } from "@/lib/catalog";
import { LEVELS, SECTIONS, type Level, type Section } from "@/lib/permissions";
import type { Locale } from "@/lib/routing";
import { ROLE_NAME_MAX } from "@/lib/staff";
import type { FormState } from "@/server/catalog-actions";
import { createRoleAction, deleteRoleAction, updateRoleAction } from "@/server/staff-actions";
import { Field, FormMessage, StepUpField, SubmitButton, inputClass, useErrorText } from "./fields";

export type RoleFormValues = { name: LocalizedText; sections: Partial<Record<Section, Level>> };

const LANG_KEY = { uz: "nameUz", cy: "nameCy", ru: "nameRu" } as const;

export function RoleForm({ id, locale, initial }: { id?: string; locale: Locale; initial: RoleFormValues }) {
  const t = useTranslations("staff");
  const c = useTranslations("catalog");
  const errorText = useErrorText();
  const [state, action] = useActionState<FormState, FormData>(id ? updateRoleAction : createRoleAction, { attempt: 0 });
  const v = (state.values as RoleFormValues | undefined) ?? initial;
  const e = state.errors ?? {};

  return (
    <form action={action} key={state.attempt} className="grid gap-5" noValidate>
      <input type="hidden" name="locale" value={locale} />
      {id && <input type="hidden" name="id" value={id} />}
      <FormMessage saved={state.saved} errors={state.errors} savedText={c("saved")} />
      <div className="grid gap-4 md:grid-cols-3">
        {TEXT_LOCALES.map((l) => (
          <Field key={l} name={`name.${l}`} label={c(`field.${LANG_KEY[l]}`)} error={errorText(e[`name.${l}`])}>
            {(p) => <input {...p} name={`name.${l}`} defaultValue={v.name[l] ?? ""} maxLength={ROLE_NAME_MAX} className={inputClass} />}
          </Field>
        ))}
      </div>
      <fieldset>
        <legend className="text-sm font-semibold">{t("sectionsTitle")}</legend>
        <ul className="mt-2 grid gap-2">
          {SECTIONS.map((s) => (
            <li key={s} className="grid gap-2 rounded-[9px] border border-line p-3 sm:grid-cols-[1fr_auto] sm:items-center">
              <span className="text-sm font-medium" id={`sec-${s}`}>
                {t(`section.${s}`)}
                {e[`sections.${s}`] && <span className="block text-xs font-semibold text-coral-ink">{errorText(e[`sections.${s}`])}</span>}
              </span>
              <span role="radiogroup" aria-labelledby={`sec-${s}`} className="flex gap-1.5">
                {LEVELS.map((level) => (
                  <label
                    key={level}
                    className="cursor-pointer rounded-lg border border-line px-3 py-1.5 text-sm has-checked:border-sky has-checked:bg-sky/10 has-checked:font-semibold has-focus-visible:ring-2 has-focus-visible:ring-sky/40"
                  >
                    <input type="radio" name={`sections.${s}`} value={level} defaultChecked={(v.sections[s] ?? "none") === level} className="sr-only" />
                    {t(`level.${level}`)}
                  </label>
                ))}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-ink-3">{t("superOnly")}</p>
      </fieldset>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <StepUpField error={e.code} />
        <SubmitButton label={id ? c("save") : t("createRole")} pendingLabel={c("saving")} />
      </div>
    </form>
  );
}

export function RoleDeleteForm({ id, locale }: { id: string; locale: Locale }) {
  const t = useTranslations("staff");
  const c = useTranslations("catalog");
  const [state, action] = useActionState<FormState, FormData>(deleteRoleAction, { attempt: 0 });
  return (
    <form
      action={action}
      onSubmit={(event) => {
        if (!window.confirm(t("deleteRoleConfirm"))) event.preventDefault();
      }}
      className="grid gap-3"
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="locale" value={locale} />
      <FormMessage errors={state.errors} savedText="" />
      <StepUpField error={state.errors?.code} />
      <div>
        <SubmitButton label={t("deleteRole")} pendingLabel={c("saving")} danger />
      </div>
    </form>
  );
}
