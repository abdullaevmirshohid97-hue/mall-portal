"use client";
// Store permission matrix (F29). Superadmin edits; other roles see it read-only.
// The version travels with the form so a save over someone else's newer save is refused.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { ORDER_STEPS } from "@/lib/cart";
import { CONTENT_MODES, PERM_FLAGS, type StorePerms } from "@/lib/store-perms";
import { updateStorePermsAction, type FormState } from "@/server/catalog-actions";
import { FormMessage, SubmitButton } from "./fields";

export function StorePermsForm({ id, perms, steps, promoSmsMonthly, version, canEdit }: { id: string; perms: StorePerms; steps: readonly string[]; promoSmsMonthly: number; version: number; canEdit: boolean }) {
  const t = useTranslations("perms");
  const c = useTranslations("catalog");
  const o = useTranslations("orders");
  const [state, action] = useActionState<FormState, FormData>(updateStorePermsAction, { attempt: 0 });

  return (
    <form action={action} className="grid gap-4" key={version}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="version" value={version} />
      <fieldset disabled={!canEdit} className="grid gap-4">
        <div role="radiogroup" aria-labelledby="perm-mode">
          <p id="perm-mode" className="text-sm font-semibold">{t("contentMode")}</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {CONTENT_MODES.map((m) => (
              <label key={m} className="flex cursor-pointer items-start gap-2 rounded-[9px] border border-line p-3 text-sm has-checked:border-sky has-checked:bg-sky/8">
                <input type="radio" name="contentMode" value={m} defaultChecked={perms.contentMode === m} className="mt-0.5" />
                <span>
                  <b className="block">{t(`mode.${m}`)}</b>
                  <span className="text-xs text-ink-3">{t(`modeHint.${m}`)}</span>
                </span>
              </label>
            ))}
          </div>
        </div>
        <ul className="grid gap-1.5 sm:grid-cols-2">
          {PERM_FLAGS.map((f) => (
            <li key={f}>
              <label className="flex cursor-pointer items-start gap-2.5 rounded-[9px] px-2 py-1.5 text-sm hover:bg-ink/4">
                <input type="checkbox" name={`perm.${f}`} defaultChecked={perms[f]} className="mt-0.5 size-4 accent-[var(--saffron)]" />
                <span>
                  {t(`flag.${f}`)}
                  {f === "requiresReview" && <span className="block text-xs text-ink-3">{t("reviewHint")}</span>}
                </span>
              </label>
            </li>
          ))}
        </ul>
        <div role="group" aria-labelledby="perm-steps" data-order-steps>
          <p id="perm-steps" className="text-sm font-semibold">{t("steps")}</p>
          <p className="text-xs text-ink-3">{t("stepsHint")}</p>
          <div className="mt-2 flex flex-wrap gap-4">
            {ORDER_STEPS.map((s) => (
              <label key={s} className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="steps" value={s} defaultChecked={steps.includes(s)} className="size-4 accent-[var(--saffron)]" />
                {o(`step.${s}`)}
              </label>
            ))}
          </div>
        </div>
        <label className="grid max-w-72 gap-1 text-sm font-semibold">
          {t("promoSms")}
          <input name="promoSmsMonthly" inputMode="numeric" pattern="\d{1,6}" maxLength={6} required defaultValue={promoSmsMonthly} className="rounded-[9px] border border-line px-3 py-2 font-normal" />
          <span className="text-xs font-normal text-ink-3">{t("promoSmsHint")}</span>
        </label>
      </fieldset>
      {canEdit ? (
        <>
          <label className="grid max-w-60 gap-1 text-sm font-semibold">
            {t("stepUpCode")}
            <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} className="rounded-[9px] border border-line px-3 py-2 font-normal" />
            <span className="text-xs font-normal text-ink-3">{t("stepUpHint")}</span>
            {state.errors?.code && <span role="alert" className="text-xs text-coral-ink">{t("stepUpBad")}</span>}
          </label>
          <FormMessage errors={state.errors} saved={state.saved} savedText={c("saved")} />
          <div>
            <SubmitButton label={t("save")} pendingLabel={c("saving")} />
          </div>
        </>
      ) : (
        <p className="text-xs text-ink-3">{t("superadminOnly")}</p>
      )}
    </form>
  );
}
