"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { STORE_STATUSES, TEXT_LOCALES, type LocalizedText, type StoreStatus } from "@/lib/catalog";
import type { Locale } from "@/lib/routing";
import { createStoreAction, updateStoreAction, type FormState } from "@/server/catalog-actions";
import { Field, FormMessage, Section, SubmitButton, inputClass, useErrorText } from "./fields";
import { LogoField } from "./LogoField";

export type StoreFormValues = {
  name: LocalizedText;
  description: LocalizedText;
  slug?: string;
  unit?: string;
  phone?: string;
  telegram?: string;
  open?: string;
  close?: string;
  status: StoreStatus;
  categoryIds: string[];
};

const LANG_KEY = { uz: "nameUz", cy: "nameCy", ru: "nameRu" } as const;

export function StoreForm({
  id,
  locale,
  initial,
  categories,
  canEdit,
  created,
  logoUrl,
}: {
  id?: string;
  /** Current logo (served from /media/l/...); uploaded separately from this form. */
  logoUrl?: string | null;
  locale: Locale;
  initial: StoreFormValues;
  categories: { id: string; name: string }[];
  canEdit: boolean;
  created?: boolean;
}) {
  const t = useTranslations("catalog");
  const errorText = useErrorText();
  const [state, action] = useActionState<FormState, FormData>(id ? updateStoreAction : createStoreAction, { attempt: 0 });
  // After an error show what was typed; after a save show the fresh data from the server.
  const v = (state.values as StoreFormValues | undefined) ?? initial;
  const e = state.errors ?? {};

  return (
    <form action={action} key={state.attempt} className="grid gap-5" noValidate>
      <input type="hidden" name="locale" value={locale} />
      {id && <input type="hidden" name="id" value={id} />}
      <FormMessage saved={state.saved || (created && state.attempt === 0)} errors={state.errors} savedText={t("saved")} />
      {!canEdit && <p className="rounded-xl bg-sun/15 px-4 py-3 text-sm">{t("readOnly")}</p>}

      <fieldset disabled={!canEdit} className="grid gap-5">
        <Section title={t("section.names")}>
          <div className="grid gap-4 md:grid-cols-3">
            {TEXT_LOCALES.map((l) => (
              <Field key={l} name={`name.${l}`} label={t(`field.${LANG_KEY[l]}`)} error={errorText(e[`name.${l}`])}>
                {(p) => <input {...p} name={`name.${l}`} defaultValue={v.name[l] ?? ""} maxLength={120} lang={l === "cy" ? "uz-Cyrl" : l === "uz" ? "uz-Latn" : "ru"} className={inputClass} />}
              </Field>
            ))}
          </div>
        </Section>

        <Section title={t("section.descriptions")}>
          <div className="grid gap-4 md:grid-cols-3">
            {TEXT_LOCALES.map((l) => (
              <Field key={l} name={`description.${l}`} label={t(`field.${LANG_KEY[l]}`)} error={errorText(e[`description.${l}`])}>
                {(p) => <textarea {...p} name={`description.${l}`} defaultValue={v.description[l] ?? ""} rows={4} maxLength={2000} className={inputClass} />}
              </Field>
            ))}
          </div>
        </Section>

        <div className="grid gap-5 lg:grid-cols-2">
          <Section title={t("section.location")}>
            <div className="grid gap-4">
              <Field name="unit" label={t("field.unit")} hint={t("field.unitHint")} error={errorText(e.unit)}>
                {(p) => <input {...p} name="unit" defaultValue={v.unit ?? ""} maxLength={20} className={inputClass} />}
              </Field>
              <Field name="slug" label={t("field.slug")} hint={t("field.slugHint")} error={errorText(e.slug)}>
                {(p) => <input {...p} name="slug" defaultValue={v.slug ?? ""} maxLength={60} className={`${inputClass} font-mono`} />}
              </Field>
              <LogoField storeId={id} url={logoUrl ?? null} canEdit={canEdit} />
            </div>
          </Section>

          <Section title={t("section.contacts")}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field name="phone" label={t("field.phone")} hint={t("field.phoneHint")} error={errorText(e.phone)}>
                {(p) => <input {...p} name="phone" type="tel" defaultValue={v.phone ?? ""} className={inputClass} />}
              </Field>
              <Field name="telegram" label={t("field.telegram")} hint={t("field.telegramHint")} error={errorText(e.telegram)}>
                {(p) => <input {...p} name="telegram" defaultValue={v.telegram ?? ""} className={inputClass} />}
              </Field>
              <Field name="open" label={t("field.open")} error={errorText(e.open)}>
                {(p) => <input {...p} name="open" type="time" defaultValue={v.open ?? ""} className={inputClass} />}
              </Field>
              <Field name="close" label={t("field.close")} error={errorText(e.close)}>
                {(p) => <input {...p} name="close" type="time" defaultValue={v.close ?? ""} className={inputClass} />}
              </Field>
            </div>
          </Section>
        </div>

        <Section title={t("section.categories")}>
          {categories.length === 0 ? (
            <p className="text-sm text-ink-3">{t("categoriesEmpty")}</p>
          ) : (
            <div className="flex flex-wrap gap-2.5">
              {categories.map((c) => (
                <label key={c.id} className="chip cursor-pointer border border-line bg-canvas has-checked:border-coral has-checked:bg-coral/10">
                  <input type="checkbox" name="categoryIds" value={c.id} defaultChecked={v.categoryIds.includes(c.id)} className="accent-[var(--coral)]" />
                  {c.name}
                </label>
              ))}
            </div>
          )}
          {e.categoryIds && <p className="mt-2 text-xs font-semibold text-coral-ink">{errorText(e.categoryIds)}</p>}
        </Section>

        <Section title={t("section.publishing")}>
          <Field name="status" label={t("field.status")} error={errorText(e.status, state.missing)}>
            {(p) => (
              <select {...p} name="status" defaultValue={v.status} className={`${inputClass} max-w-xs`}>
                {STORE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {t(`status.${s}`)}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </Section>

        {canEdit && (
          <div className="flex justify-end">
            <SubmitButton label={id ? t("save") : t("create")} pendingLabel={t("saving")} />
          </div>
        )}
      </fieldset>
    </form>
  );
}
