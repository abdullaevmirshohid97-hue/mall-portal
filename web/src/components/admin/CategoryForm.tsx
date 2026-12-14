"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { TEXT_LOCALES, type LocalizedText } from "@/lib/catalog";
import type { Locale } from "@/lib/routing";
import { createCategoryAction, updateCategoryAction, type FormState } from "@/server/catalog-actions";
import { Field, FormMessage, SubmitButton, inputClass, useErrorText } from "./fields";

export type CategoryFormValues = { name: LocalizedText; slug?: string; sortOrder?: string | number };

const LANG_KEY = { uz: "nameUz", cy: "nameCy", ru: "nameRu" } as const;

export function CategoryForm({
  id,
  locale,
  initial,
}: {
  id?: string;
  locale: Locale;
  initial: CategoryFormValues;
}) {
  const t = useTranslations("catalog");
  const errorText = useErrorText();
  const [state, action] = useActionState<FormState, FormData>(id ? updateCategoryAction : createCategoryAction, { attempt: 0 });
  // A successful create clears the form for the next category.
  const v = (state.values as CategoryFormValues | undefined) ?? initial;
  const e = state.errors ?? {};

  return (
    <form action={action} key={state.attempt} className="grid gap-4" noValidate>
      <input type="hidden" name="locale" value={locale} />
      {id && <input type="hidden" name="id" value={id} />}
      <FormMessage saved={state.saved} errors={state.errors} savedText={t("saved")} />
      <div className="grid gap-4 md:grid-cols-3">
        {TEXT_LOCALES.map((l) => (
          <Field key={l} name={`name.${l}`} label={t(`field.${LANG_KEY[l]}`)} error={errorText(e[`name.${l}`])}>
            {(p) => <input {...p} name={`name.${l}`} defaultValue={v.name[l] ?? ""} maxLength={60} className={inputClass} />}
          </Field>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-[1fr_160px]">
        <Field name="slug" label={t("field.slug")} hint={t("field.slugHint")} error={errorText(e.slug)}>
          {(p) => <input {...p} name="slug" defaultValue={v.slug ?? ""} maxLength={60} className={`${inputClass} font-mono`} />}
        </Field>
        <Field name="sortOrder" label={t("field.sortOrder")} error={errorText(e.sortOrder)}>
          {(p) => <input {...p} name="sortOrder" type="number" min={0} max={9999} defaultValue={String(v.sortOrder ?? 0)} className={inputClass} />}
        </Field>
      </div>
      <div className="flex justify-end">
        <SubmitButton label={id ? t("save") : t("create")} pendingLabel={t("saving")} />
      </div>
    </form>
  );
}
