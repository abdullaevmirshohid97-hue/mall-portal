"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { STORE_STATUSES, TEXT_LOCALES, type LocalizedText } from "@/lib/catalog";
import type { ProductStatus, PublishGap } from "@/lib/products";
import type { Locale } from "@/lib/routing";
import { saveProductAction, type ProductFormState } from "@/server/product-actions";
import { Field, Section, SubmitButton, inputClass } from "@/components/admin/fields";

export type ProductFormValues = {
  name: LocalizedText;
  description: LocalizedText;
  price: string;
  salePrice: string;
  mxik: string;
  packageCode: string;
  vatPercent: string;
  categoryId: string;
  inStock: boolean;
  /** Stock is counted in "Ombor": in stock follows the ledger (Stage 9). */
  trackStock?: boolean;
  status: ProductStatus;
};

const NAME_KEY = { uz: "nameUz", cy: "nameCy", ru: "nameRu" } as const;
const DESC_KEY = { uz: "descUz", cy: "descCy", ru: "descRu" } as const;
const LANG = { uz: "uz-Latn", cy: "uz-Cyrl", ru: "ru" } as const;

/** products.errors.* first, then the shared catalog.errors.* (required, tooLong, forbidden...). */
function useProductErrors() {
  const t = useTranslations("products");
  const c = useTranslations("catalog");
  return (code: string | undefined, gaps?: PublishGap[]) => {
    if (!code) return undefined;
    if (code === "publishBlocked") return t("errors.publishBlocked", { fields: (gaps ?? []).map((g) => t(`gap.${g}`)).join(", ") });
    if (t.has(`errors.${code}`)) return t(`errors.${code}`);
    return c.has(`errors.${code}`) ? c(`errors.${code}`) : c("errors.invalid");
  };
}

export function ProductForm({
  id,
  locale,
  initial,
  categories,
  canEdit,
  created,
  review,
}: {
  id?: string;
  locale: Locale;
  initial: ProductFormValues;
  categories: { id: string; name: string }[];
  canEdit: boolean;
  created?: boolean;
  /** Mall review state (F9): current status, the reason it was sent back, and whether this store is reviewed. */
  review: { status: string; note: string | null; required: boolean };
}) {
  const t = useTranslations("products");
  const c = useTranslations("catalog");
  const errorText = useProductErrors();
  const [state, action] = useActionState<ProductFormState, FormData>(saveProductAction, { attempt: 0 });
  const typed = state.values as (Omit<ProductFormValues, "status"> & { status?: ProductStatus }) | undefined;
  const v: ProductFormValues = typed ? { ...initial, ...typed, status: typed.status ?? initial.status } : initial;
  const e = state.errors ?? {};
  const formError = e._form ? errorText(e._form) : undefined;

  return (
    <form action={action} key={state.attempt} className="grid gap-5" noValidate>
      <input type="hidden" name="locale" value={locale} />
      {id && <input type="hidden" name="id" value={id} />}
      {formError && (
        <p role="alert" className="rounded-[10px] bg-danger-soft px-4 py-3 text-sm font-semibold text-danger">
          {formError}
        </p>
      )}
      {!formError && (state.saved || (created && state.attempt === 0)) && (
        <p role="status" className="rounded-[10px] bg-success-soft px-4 py-3 text-sm font-semibold text-success">
          ✓ {state.saved ? (state.status === "pending" ? t("review.sent") : t("saved")) : t("created")}
        </p>
      )}
      {!state.saved && review.status === "pending" && (
        <p role="status" className="rounded-[10px] bg-lapis-soft px-4 py-3 text-sm font-semibold text-lapis">
          {t("review.waiting")}
        </p>
      )}
      {!state.saved && review.status !== "pending" && review.note && (
        <div role="alert" className="rounded-[10px] border border-warning/30 bg-warning-soft px-4 py-3 text-sm">
          <b className="block font-semibold text-warning">{t("review.returned")}</b>
          <span className="text-ink">{review.note}</span>
        </div>
      )}

      <fieldset disabled={!canEdit} className="grid gap-5">
        <Section title={t("section.main")}>
          <div className="grid gap-4">
            {TEXT_LOCALES.map((l) => (
              <Field key={l} name={`name.${l}`} label={t(`field.${NAME_KEY[l]}`)} error={errorText(e[`name.${l}`])}>
                {(p) => <input {...p} name={`name.${l}`} defaultValue={v.name[l] ?? ""} maxLength={120} lang={LANG[l]} className={inputClass} />}
              </Field>
            ))}
            <Field name="categoryId" label={t("field.category")} error={errorText(e.categoryId)}>
              {(p) => (
                <select {...p} name="categoryId" defaultValue={v.categoryId} className={inputClass}>
                  <option value="">{t("field.noCategory")}</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <details className="group" open={Boolean(v.description.uz || v.description.cy || v.description.ru)}>
              <summary className="cursor-pointer text-sm font-semibold text-lapis">{t("field.descUz")} · {t("field.descCy")} · {t("field.descRu")}</summary>
              <div className="mt-3 grid gap-4">
                {TEXT_LOCALES.map((l) => (
                  <Field key={l} name={`description.${l}`} label={t(`field.${DESC_KEY[l]}`)} error={errorText(e[`description.${l}`])}>
                    {(p) => <textarea {...p} name={`description.${l}`} defaultValue={v.description[l] ?? ""} rows={3} maxLength={2000} lang={LANG[l]} className={inputClass} />}
                  </Field>
                ))}
              </div>
            </details>
          </div>
        </Section>

        <Section title={t("section.price")}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field name="price" label={t("field.price")} hint={t("field.priceHint")} error={errorText(e.price)}>
              {(p) => <input {...p} name="price" inputMode="numeric" defaultValue={v.price} className={`${inputClass} tabular-nums`} />}
            </Field>
            <Field name="salePrice" label={t("field.salePrice")} hint={t("field.salePriceHint")} error={errorText(e.salePrice)}>
              {(p) => <input {...p} name="salePrice" inputMode="numeric" defaultValue={v.salePrice} className={`${inputClass} tabular-nums`} />}
            </Field>
            <Field name="mxik" label={t("field.mxik")} hint={t("field.mxikHint")} error={errorText(e.mxik)}>
              {(p) => <input {...p} name="mxik" inputMode="numeric" defaultValue={v.mxik} maxLength={30} className={`${inputClass} font-mono`} />}
            </Field>
            <Field name="packageCode" label={t("field.packageCode")} hint={t("field.packageCodeHint")} error={errorText(e.packageCode)}>
              {(p) => <input {...p} name="packageCode" inputMode="numeric" defaultValue={v.packageCode} maxLength={30} className={`${inputClass} font-mono`} />}
            </Field>
            <Field name="vatPercent" label={t("field.vatPercent")} hint={t("field.vatHint")} error={errorText(e.vatPercent)}>
              {(p) => (
                <select {...p} name="vatPercent" defaultValue={v.vatPercent} className={inputClass}>
                  <option value="">{t("field.vatNone")}</option>
                  <option value="12">12%</option>
                  <option value="0">0% ({t("field.vatExempt")})</option>
                </select>
              )}
            </Field>
          </div>
        </Section>

        <Section title={t("section.publishing")}>
          <div className="grid items-end gap-4 sm:grid-cols-2">
            <Field name="status" label={t("field.status")} error={errorText(e.status, state.gaps)}>
              {(p) => (
                <select {...p} name="status" defaultValue={v.status} className={inputClass}>
                  {STORE_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s === "published" && review.required ? t("review.publishOption") : c(`status.${s}`)}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            {initial.trackStock ? (
              <p className="flex h-11 items-center text-sm text-ink-2" data-product-tracked>
                {initial.inStock ? t("field.inStockTracked") : t("field.outOfStockTracked")}
              </p>
            ) : (
              <label className="flex h-11 items-center gap-2.5 text-sm font-semibold">
                <input type="checkbox" name="inStock" defaultChecked={v.inStock} className="size-4 accent-[var(--lapis)]" />
                {t("field.inStock")}
              </label>
            )}
          </div>
        </Section>

        {canEdit && (
          <div className="sticky bottom-0 -mx-5 flex justify-end border-t border-line bg-canvas/95 px-5 py-3 backdrop-blur">
            <SubmitButton label={id ? t("save") : t("create")} pendingLabel={t("saving")} />
          </div>
        )}
      </fieldset>
    </form>
  );
}
