"use client";
// Admin controls for screens (Stage 5 A): add/edit form, the one-time pairing
// code, and unpairing every device of a screen.

import { useActionState, useEffect, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { createScreenAction, pairingCodeAction, revokeScreenAction, updateScreenAction, type ScreenFormState } from "@/server/screen-actions";
import { Field, FormMessage, inputClass, useErrorText } from "@/components/admin/fields";
import { formatPairingCode } from "@/lib/screens";

export type ZoneOption = { key: string; text: string };
type Values = { name?: string; kind?: string; orientation?: string; zoneKey?: string };

export function ScreenForm({ id, zones, initial }: { id?: string; zones: ZoneOption[]; initial?: Values }) {
  const t = useTranslations("screens");
  const errorText = useErrorText();
  const [state, action, pending] = useActionState<ScreenFormState, FormData>(id ? updateScreenAction : createScreenAction, { attempt: 0 });
  const v: Values = (state.values as Values | undefined) ?? (state.saved && !id ? {} : (initial ?? {}));
  const e = state.errors ?? {};
  const [kind, setKind] = useState(v.kind || "kiosk");
  return (
    <form action={action} key={state.attempt} className="grid gap-4" noValidate>
      <FormMessage saved={state.saved} errors={state.errors} savedText={id ? t("saved") : t("created")} />
      {id && <input type="hidden" name="id" value={id} />}
      <fieldset disabled={pending} className="grid gap-4 sm:grid-cols-[1fr_160px_160px]">
        <Field name="name" label={t("field.name")} hint={t("field.nameHint")} error={errorText(e.name)}>
          {(p) => <input {...p} name="name" defaultValue={v.name ?? ""} maxLength={80} className={inputClass} />}
        </Field>
        <Field name="kind" label={t("field.kind")} error={errorText(e.kind)}>
          {(p) => (
            <select {...p} name="kind" value={kind} onChange={(ev) => setKind(ev.target.value)} className={inputClass}>
              <option value="kiosk">{t("kind.kiosk")}</option>
              <option value="display">{t("kind.display")}</option>
            </select>
          )}
        </Field>
        <Field name="orientation" label={t("field.orientation")} error={errorText(e.orientation)}>
          {(p) => (
            <select {...p} name="orientation" defaultValue={v.orientation ?? "portrait"} className={inputClass}>
              <option value="portrait">{t("orientation.portrait")}</option>
              <option value="landscape">{t("orientation.landscape")}</option>
            </select>
          )}
        </Field>
        {kind === "kiosk" && (
          <div className="sm:col-span-3">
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
        )}
        <div className="flex justify-end sm:col-span-3">
          <button type="submit" className="btn btn-primary">
            {id ? t("save") : t("create")}
          </button>
        </div>
      </fieldset>
    </form>
  );
}

/** Makes a one-time code and shows it with a countdown; the digits are never shown again. */
export function PairingCode({ id }: { id: string }) {
  const t = useTranslations("screens");
  const [busy, start] = useTransition();
  const [code, setCode] = useState<{ code: string; until: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!code) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [code]);
  const left = code ? Math.max(0, Math.round((code.until - now) / 1000)) : 0;
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        className="btn btn-sm"
        disabled={busy}
        onClick={() =>
          start(async () => {
            const r = await pairingCodeAction(id);
            if (r.ok) {
              setCode({ code: r.code, until: new Date(r.expiresAt).getTime() });
              setNow(Date.now());
              setError(null);
            } else setError(r.error);
          })
        }
      >
        {code ? t("newCode") : t("pair")}
      </button>
      {code && left > 0 && (
        <span className="rounded-lg bg-saffron/15 px-2.5 py-1 font-mono text-base font-bold tracking-wider tabular-nums" data-pairing-code>
          {formatPairingCode(code.code)}
          <span className="ml-2 text-xs font-normal text-ink-2">{t("codeLeft", { m: Math.floor(left / 60), s: String(left % 60).padStart(2, "0") })}</span>
        </span>
      )}
      {code && left === 0 && <span className="text-xs text-ink-3">{t("codeExpired")}</span>}
      {error && <span className="text-xs text-danger">{error}</span>}
    </span>
  );
}

export function RevokeButton({ id }: { id: string }) {
  const t = useTranslations("screens");
  const [busy, start] = useTransition();
  return (
    <button
      type="button"
      className="btn btn-sm"
      disabled={busy}
      onClick={() => {
        if (!window.confirm(t("revokeConfirm"))) return;
        start(async () => {
          await revokeScreenAction(id);
        });
      }}
    >
      {t("revoke")}
    </button>
  );
}
