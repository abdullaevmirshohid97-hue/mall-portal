"use client";
// Store and mall controls for returns and reviews (Stage 12; F24, F25).
import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { inputClass } from "@/components/admin/fields";
import {
  approveReturnAction,
  mallPolicyAction,
  moderateReviewAction,
  rejectReturnAction,
  replyReviewAction,
  retryRefundAction,
  storePolicyAction,
  type ReturnFormState,
} from "@/server/return-actions";

const INIT = { attempt: 0 } as ReturnFormState;

function useErr() {
  const t = useTranslations("returns");
  return (code?: string) => (code ? (t.has(`errors.${code}`) ? t(`errors.${code}`) : t("errors.invalid")) : undefined);
}

function Alert({ text }: { text?: string }) {
  return text ? (
    <p role="alert" className="text-sm font-semibold text-coral-ink">
      {text}
    </p>
  ) : null;
}

/** The goods are back: how the money goes back and whether they go on the shelf. */
export function ApproveReturnForm({ id, providerOk, provider }: { id: string; providerOk: boolean; provider: string | null }) {
  const t = useTranslations("returns");
  const [s, act, busy] = useActionState(approveReturnAction, INIT);
  const err = useErr();
  return (
    <form action={act} className="grid gap-2" data-approve-return>
      <input type="hidden" name="id" value={id} />
      <label className="text-sm font-semibold">
        {t("method")}
        <select name="method" required defaultValue="cash" className={inputClass}>
          <option value="cash">{t("methods.cash")}</option>
          {providerOk && <option value="provider">{t("methods.provider", { provider: provider ?? "" })}</option>}
        </select>
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="restock" defaultChecked />
        {t("restock")}
      </label>
      <button disabled={busy} className="rounded-full bg-success px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
        {t("approve")}
      </button>
      <Alert text={err(s.errors?.method ?? s.errors?._form)} />
    </form>
  );
}

export function RejectReturnForm({ id }: { id: string }) {
  const t = useTranslations("returns");
  const [open, setOpen] = useState(false);
  const [s, act, busy] = useActionState(rejectReturnAction, INIT);
  const err = useErr();
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-left text-sm font-semibold text-coral-ink underline-offset-4 hover:underline">
        {t("reject")}
      </button>
    );
  }
  return (
    <form action={act} className="grid gap-2" data-reject-return>
      <input type="hidden" name="id" value={id} />
      <label className="text-sm font-semibold">
        {t("rejectNote")}
        <input name="note" required minLength={3} maxLength={300} className={inputClass} />
      </label>
      <button disabled={busy} className="rounded-full bg-coral px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
        {t("rejectConfirm")}
      </button>
      <Alert text={err(s.errors?.note ?? s.errors?._form)} />
    </form>
  );
}

export function RetryRefundButton({ id }: { id: string }) {
  const t = useTranslations("returns");
  const [s, act, busy] = useActionState(retryRefundAction, INIT);
  const err = useErr();
  return (
    <form action={act} className="grid gap-1">
      <input type="hidden" name="id" value={id} />
      <button disabled={busy} className="rounded-full bg-primary px-4 py-2 text-sm font-bold text-on-primary disabled:opacity-50">
        {t("retryRefund")}
      </button>
      <Alert text={err(s.errors?._form)} />
    </form>
  );
}

export function PolicyForm({ scope, days, minDays, terms, readOnly }: { scope: "store" | "mall"; days: number; minDays: number; terms: Record<string, string | undefined>; readOnly?: boolean }) {
  const t = useTranslations("returns");
  const [s, act, busy] = useActionState(scope === "mall" ? mallPolicyAction : storePolicyAction, INIT);
  const err = useErr();
  return (
    <form action={act} className="grid gap-3" data-policy-form={scope}>
      <label className="text-sm font-semibold">
        {t("days")}
        <input name="days" type="number" min={minDays} max={365} required defaultValue={days} disabled={readOnly} className={`${inputClass} max-w-32`} />
        {scope === "store" && <span className="mt-1 block text-xs font-normal text-ink-3">{t("daysHint", { n: minDays })}</span>}
        <Alert text={err(s.errors?.days)} />
      </label>
      {(["uz", "cy", "ru"] as const).map((l) => (
        <label key={l} className="text-sm font-semibold">
          {t("terms")} · {l.toUpperCase()}
          <textarea name={`terms_${l}`} maxLength={1000} rows={2} defaultValue={terms[l] ?? ""} disabled={readOnly} className={inputClass} />
        </label>
      ))}
      {!readOnly && (
        <button disabled={busy} className="justify-self-start rounded-full bg-primary px-4 py-2 text-sm font-bold text-on-primary disabled:opacity-50">
          {t("save")}
        </button>
      )}
      {s.saved && <p className="text-sm font-semibold text-success">{t("saved")}</p>}
      <Alert text={err(s.errors?._form)} />
    </form>
  );
}

export function ReplyForm({ id, reply }: { id: string; reply: string | null }) {
  const t = useTranslations("returns");
  const [s, act, busy] = useActionState(replyReviewAction, INIT);
  const err = useErr();
  return (
    <form action={act} className="grid gap-2" data-reply-form>
      <input type="hidden" name="id" value={id} />
      <label className="text-sm font-semibold">
        {t("reply")}
        <textarea name="reply" required maxLength={1000} rows={2} defaultValue={reply ?? ""} className={inputClass} />
      </label>
      <button disabled={busy} className="justify-self-start rounded-full bg-primary px-4 py-2 text-sm font-bold text-on-primary disabled:opacity-50">
        {t(reply ? "replyUpdate" : "replySend")}
      </button>
      {s.saved && <p className="text-sm font-semibold text-success">{t("saved")}</p>}
      <Alert text={err(s.errors?.reply ?? s.errors?._form)} />
    </form>
  );
}

export function ModerateReviewForm({ id }: { id: string }) {
  const t = useTranslations("returns");
  const [s, act, busy] = useActionState(moderateReviewAction, INIT);
  const err = useErr();
  return (
    <form action={act} className="grid gap-2" data-moderate-review>
      <input type="hidden" name="id" value={id} />
      <label className="text-sm font-semibold">
        {t("hideReason")}
        <input name="reason" maxLength={300} className={inputClass} />
      </label>
      <div className="flex gap-2">
        <button name="action" value="publish" disabled={busy} className="rounded-full bg-success px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
          {t("publish")}
        </button>
        <button name="action" value="hide" disabled={busy} className="rounded-full bg-coral px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
          {t("hide")}
        </button>
      </div>
      <Alert text={err(s.errors?.reason ?? s.errors?._form)} />
    </form>
  );
}
