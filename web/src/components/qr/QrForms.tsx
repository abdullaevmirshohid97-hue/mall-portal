"use client";
// QR point form (F19): create (code optional, random if empty) and edit (the
// printed code is fixed). Zone = the qr/entrance zone of the published map.

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { createQrPointAction, updateQrPointAction, type QrFormState } from "@/server/qr-actions";
import { Field, FormMessage, inputClass, useErrorText } from "@/components/admin/fields";

export type ZoneOption = { key: string; text: string };
export type QrValues = { code?: string; zoneKey?: string; label?: { uz?: string; cy?: string; ru?: string }; target?: string };

export function QrPointForm({ id, zones, initial }: { id?: string; zones: ZoneOption[]; initial?: QrValues }) {
  const t = useTranslations("qr");
  const errorText = useErrorText();
  const [state, action, pending] = useActionState<QrFormState, FormData>(id ? updateQrPointAction : createQrPointAction, { attempt: 0 });
  const back = state.values as QrValues | undefined;
  const v: QrValues = back ?? (state.saved && !id ? {} : (initial ?? {}));
  const e = state.errors ?? {};
  const target = v.target ?? "site";

  return (
    <form action={action} key={state.attempt} className="grid gap-4" noValidate>
      <FormMessage saved={state.saved} errors={state.errors} savedText={id ? t("saved") : t("created")} />
      {id && <input type="hidden" name="id" value={id} />}
      <fieldset disabled={pending} className="grid gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          {!id && (
            <Field name="code" label={t("field.code")} hint={t("field.codeHint")} error={errorText(e.code)}>
              {(p) => <input {...p} name="code" defaultValue={v.code ?? ""} maxLength={32} spellCheck={false} autoCapitalize="none" className={`${inputClass} font-mono lowercase`} />}
            </Field>
          )}
          <Field name="zoneKey" label={t("field.zone")} hint={t("field.zoneHint")} error={errorText(e.zoneKey)}>
            {(p) => (
              <select {...p} name="zoneKey" defaultValue={v.zoneKey ?? ""} className={inputClass}>
                <option value="">{t("field.noZone")}</option>
                {zones.map((z) => (
                  <option key={z.key} value={z.key}>
                    {z.text}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          {(["uz", "cy", "ru"] as const).map((l) => (
            <Field key={l} name={`label.${l}`} label={t(`field.label.${l}`)} error={errorText(e[`label.${l}`])}>
              {(p) => <input {...p} name={`label.${l}`} defaultValue={v.label?.[l] ?? ""} maxLength={80} className={inputClass} />}
            </Field>
          ))}
        </div>
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-semibold">{t("field.target")}</legend>
          {(["site", "bot", "choice"] as const).map((k) => (
            <label key={k} className="flex items-start gap-2 text-sm">
              <input type="radio" name="target" value={k} defaultChecked={target === k} className="mt-1" />
              <span>
                <b>{t(`target.${k}`)}</b> — <span className="text-ink-2">{t(`targetHint.${k}`)}</span>
              </span>
            </label>
          ))}
          {e.target && <p className="text-sm text-danger">{errorText(e.target)}</p>}
        </fieldset>
        <div className="flex justify-end">
          <button type="submit" className="btn btn-primary">
            {id ? t("save") : t("create")}
          </button>
        </div>
      </fieldset>
    </form>
  );
}

/** Opens the browser's print dialog for the sticker block. */
export function PrintButton({ label }: { label: string }) {
  return (
    <button type="button" className="btn" onClick={() => window.print()}>
      {label}
    </button>
  );
}
