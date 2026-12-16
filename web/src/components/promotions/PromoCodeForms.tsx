"use client";
// Promo code controls (F27): the create form (store or mall), the till box
// where a cashier checks and uses a code, and the on/off switch per code.

import { useActionState, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { createMallCodeAction, createStoreCodeAction, tillAction, type CodeFormState, type TillState } from "@/server/promo-code-actions";
import { Field, FormMessage, inputClass, useErrorText } from "@/components/admin/fields";

const formatUzs = (n: number) => new Intl.NumberFormat("ru-RU").format(n).replace(/ /g, " ");

export function PromoCodeForm({
  area,
  promotions,
  today,
  canEdit = true,
}: {
  area: "cabinet" | "admin";
  promotions: { id: string; title: string }[];
  today: string;
  canEdit?: boolean;
}) {
  const t = useTranslations("promoCodes");
  const c = useTranslations("catalog");
  const errorText = useErrorText();
  const [state, action, pending] = useActionState<CodeFormState, FormData>(area === "cabinet" ? createStoreCodeAction : createMallCodeAction, { attempt: 0 });
  const v = (state.values ?? {}) as Record<string, string>;
  const e = state.errors ?? {};
  const [kind, setKind] = useState(v.kind || "percent");

  return (
    <form action={action} key={state.attempt} className="grid gap-4" noValidate>
      <FormMessage saved={state.saved} errors={state.errors} savedText={t("created")} />
      <fieldset disabled={!canEdit || pending} className="grid gap-4">
        <div className="grid gap-4 sm:grid-cols-[1fr_150px_150px]">
          <Field name="code" label={t("field.code")} hint={t("field.codeHint")} error={errorText(e.code)}>
            {(p) => <input {...p} name="code" defaultValue={v.code ?? ""} maxLength={20} autoCapitalize="characters" spellCheck={false} className={`${inputClass} font-mono uppercase`} />}
          </Field>
          <Field name="kind" label={t("field.kind")} error={errorText(e.kind)}>
            {(p) => (
              <select {...p} name="kind" value={kind} onChange={(ev) => setKind(ev.target.value)} className={inputClass}>
                <option value="percent">{t("kind.percent")}</option>
                <option value="amount">{t("kind.amount")}</option>
              </select>
            )}
          </Field>
          <Field name="value" label={kind === "percent" ? t("field.percent") : t("field.amount")} error={errorText(e.value)}>
            {(p) => <input {...p} name="value" inputMode="numeric" defaultValue={v.value ?? ""} maxLength={12} className={inputClass} />}
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field name="from" label={t("field.from")} error={errorText(e.from)}>
            {(p) => <input {...p} name="from" type="date" min={today} defaultValue={v.from ?? today} className={inputClass} />}
          </Field>
          <Field name="to" label={t("field.to")} error={errorText(e.to)}>
            {(p) => <input {...p} name="to" type="date" min={today} defaultValue={v.to ?? ""} className={inputClass} />}
          </Field>
          <Field name="maxUses" label={t("field.maxUses")} hint={t("field.maxUsesHint")} error={errorText(e.maxUses)}>
            {(p) => <input {...p} name="maxUses" inputMode="numeric" defaultValue={v.maxUses ?? ""} maxLength={8} className={inputClass} />}
          </Field>
        </div>
        {promotions.length > 0 && (
          <Field name="promotionId" label={t("field.promotion")} hint={t("field.promotionHint")} error={errorText(e.promotionId)}>
            {(p) => (
              <select {...p} name="promotionId" defaultValue={v.promotionId ?? ""} className={inputClass}>
                <option value="">{t("field.noPromotion")}</option>
                {promotions.map((pr) => (
                  <option key={pr.id} value={pr.id}>
                    {pr.title}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
        <div className="flex justify-end">
          <button type="submit" className="btn btn-primary">
            {pending ? c("saving") : t("create")}
          </button>
        </div>
      </fieldset>
    </form>
  );
}

/** Cabinet till box: type the code (and the order sum), check, then use. */
export function TillBox() {
  const t = useTranslations("promoCodes");
  const [state, action, pending] = useActionState<TillState, FormData>(tillAction, { attempt: 0 });
  const v = state.values ?? { code: "", order: "" };
  const err = state.error ? (t.has(`till.errors.${state.error}`) ? t(`till.errors.${state.error}`) : t("till.errors.unknown")) : null;
  return (
    <form action={action} key={state.attempt} className="grid content-start gap-3 rounded-[12px] border border-saffron/50 bg-surface p-5">
      <h2 className="text-lg font-bold">{t("till.title")}</h2>
      <p className="text-sm text-ink-2">{t("till.intro")}</p>
      <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
        <label className="grid gap-1.5 text-sm font-semibold">
          {t("till.code")}
          <input name="code" defaultValue={v.code} required maxLength={40} autoComplete="off" spellCheck={false} className={`${inputClass} font-mono text-lg uppercase`} />
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">
          {t("till.order")}
          <input name="order" defaultValue={v.order} inputMode="numeric" maxLength={14} placeholder="250 000" className={inputClass} />
        </label>
      </div>
      {err && (
        <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm font-semibold text-danger">
          {err}
        </p>
      )}
      {state.done === "checked" && state.check && (
        <p role="status" className="rounded-lg bg-success-soft px-3 py-2 text-sm text-success">
          {t("till.valid", { code: state.check.code, discount: state.check.kind === "percent" ? `${state.check.value}%` : `${formatUzs(state.check.value)} so'm` })}
          {state.check.discountUzs !== null && <b> {t("till.discount", { sum: formatUzs(state.check.discountUzs) })}</b>}
          {state.check.usesLeft !== null && <span> · {t("till.left", { n: state.check.usesLeft })}</span>}
          {state.check.mall && <span> · {t("till.mall")}</span>}
        </p>
      )}
      {state.done === "used" && (
        <p role="status" className="rounded-lg bg-success-soft px-3 py-2 text-sm font-semibold text-success">
          ✓ {t("till.used")}
          {state.discountUzs != null && ` ${t("till.discount", { sum: formatUzs(state.discountUzs) })}`}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="submit" name="intent" value="check" disabled={pending} className="btn">
          {t("till.check")}
        </button>
        <button type="submit" name="intent" value="use" disabled={pending} className="btn btn-primary">
          {t("till.use")}
        </button>
      </div>
    </form>
  );
}

export function CodeToggle({ id, active, toggle }: { id: string; active: boolean; toggle: (id: unknown, active: boolean) => Promise<{ ok: boolean; error?: string }> }) {
  const t = useTranslations("promoCodes");
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        className="btn btn-sm"
        disabled={busy}
        onClick={() =>
          start(async () => {
            const r = await toggle(id, !active);
            setError(r.ok ? null : (r.error ?? "unknown"));
          })
        }
      >
        {active ? t("turnOff") : t("turnOn")}
      </button>
      {error && <span className="text-xs text-danger">{error}</span>}
    </span>
  );
}
