"use client";
// Promotion form (F6), shared by the store cabinet and the mall admin. Title and
// terms in three languages, whole days (Tashkent), the products on sale, and the
// button that says what happens: save a draft, go live / send to the mall, or hide.

import { useActionState, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { TEXT_LOCALES, type LocalizedText } from "@/lib/catalog";
import type { Locale } from "@/lib/routing";
import { saveMallPromotionAction, saveStorePromotionAction, type PromoFormState } from "@/server/promotion-actions";
import { Field, FormMessage, inputClass, useErrorText } from "@/components/admin/fields";

export type PromotionFormValues = {
  title: LocalizedText;
  terms: LocalizedText;
  from: string;
  to: string;
  productIds: string[];
};

export type ProductOption = { id: string; label: string; hint?: string };

const LANG = { uz: "UZ", cy: "ЎЗ", ru: "RU" } as const;

export function PromotionForm({
  area,
  locale,
  id,
  initial,
  products,
  underReview = false,
  canEdit = true,
  today,
}: {
  area: "cabinet" | "admin";
  locale: Locale;
  id?: string;
  initial: PromotionFormValues;
  products: ProductOption[];
  /** Cabinet: the store is under mall review, so "publish" means "send to the mall". */
  underReview?: boolean;
  canEdit?: boolean;
  /** Tashkent day, for the date picker's lower bound. */
  today: string;
}) {
  const t = useTranslations("promotions");
  const c = useTranslations("catalog");
  const errorText = useErrorText();
  const [state, action, pending] = useActionState<PromoFormState, FormData>(area === "cabinet" ? saveStorePromotionAction : saveMallPromotionAction, {
    attempt: 0,
  });
  const v = (state.values as PromotionFormValues | undefined) ?? initial;
  const e = state.errors ?? {};
  const [filter, setFilter] = useState("");
  const [picked, setPicked] = useState<Set<string>>(() => new Set(v.productIds));
  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return q ? products.filter((p) => p.label.toLowerCase().includes(q)) : products;
  }, [filter, products]);

  const toggle = (pid: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(pid)) next.delete(pid);
      else next.add(pid);
      return next;
    });

  const savedText = state.status === "pending" ? t("savedPending") : state.status === "published" ? t("savedLive") : c("saved");

  return (
    <form action={action} key={state.attempt} className="grid gap-5" noValidate>
      <input type="hidden" name="locale" value={locale} />
      {id && <input type="hidden" name="id" value={id} />}
      {[...picked].map((pid) => (
        <input key={pid} type="hidden" name="productIds" value={pid} />
      ))}
      <FormMessage saved={state.saved} errors={state.errors} savedText={savedText} />
      <fieldset disabled={!canEdit || pending} className="grid gap-5">
        <div className="grid gap-4 md:grid-cols-3">
          {TEXT_LOCALES.map((l) => (
            <Field key={l} name={`title.${l}`} label={`${t("field.title")} · ${LANG[l]}`} error={errorText(e[`title.${l}`])}>
              {(p) => <input {...p} name={`title.${l}`} defaultValue={v.title[l] ?? ""} maxLength={120} required={l === "uz"} className={inputClass} />}
            </Field>
          ))}
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {TEXT_LOCALES.map((l) => (
            <Field key={l} name={`terms.${l}`} label={`${t("field.terms")} · ${LANG[l]}`} hint={l === "uz" ? t("field.termsHint") : undefined} error={errorText(e[`terms.${l}`])}>
              {(p) => <textarea {...p} name={`terms.${l}`} defaultValue={v.terms[l] ?? ""} maxLength={1000} rows={3} className={inputClass} />}
            </Field>
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:max-w-xl">
          <Field name="from" label={t("field.from")} error={errorText(e.from)}>
            {(p) => <input {...p} name="from" type="date" defaultValue={v.from} min={id ? undefined : today} className={inputClass} />}
          </Field>
          <Field name="to" label={t("field.to")} hint={t("field.toHint")} error={errorText(e.to)}>
            {(p) => <input {...p} name="to" type="date" defaultValue={v.to} min={today} className={inputClass} />}
          </Field>
        </div>

        <div className="rounded-[10px] border border-line bg-surface p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-bold">{t("field.products")}</h3>
            <span className="text-sm text-ink-3 tabular-nums">{t("pickedCount", { n: picked.size })}</span>
          </div>
          <p className="mt-1 text-xs text-ink-3">{t("field.productsHint")}</p>
          {e.productIds && <p className="mt-2 text-xs font-semibold text-coral-ink">{errorText(e.productIds)}</p>}
          {products.length === 0 ? (
            <p className="mt-3 text-sm text-ink-2">{t("noProducts")}</p>
          ) : (
            <>
              <label className="sr-only" htmlFor="promo-product-filter">
                {t("filterProducts")}
              </label>
              <input
                id="promo-product-filter"
                value={filter}
                onChange={(ev) => setFilter(ev.target.value)}
                placeholder={t("filterProducts")}
                className={`${inputClass} mt-3`}
              />
              <ul className="mt-3 grid max-h-72 gap-1 overflow-y-auto sm:grid-cols-2">
                {shown.map((p) => (
                  <li key={p.id}>
                    <label className="flex cursor-pointer items-start gap-2.5 rounded-lg px-2 py-1.5 hover:bg-subtle">
                      <input type="checkbox" checked={picked.has(p.id)} onChange={() => toggle(p.id)} className="mt-1 size-4 accent-[var(--color-saffron,#e0a100)]" />
                      <span className="min-w-0 text-sm">
                        <span className="block truncate font-semibold">{p.label}</span>
                        {p.hint && <span className="block text-xs text-ink-3">{p.hint}</span>}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        {underReview && <p className="rounded-[10px] bg-lapis-soft px-4 py-2.5 text-sm text-lapis">{t("reviewNotice")}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="submit" name="intent" value="draft" className="btn">
            {t("saveDraft")}
          </button>
          <button type="submit" name="intent" value="published" className="btn btn-primary">
            {pending ? c("saving") : underReview ? t("sendToReview") : t("publish")}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
