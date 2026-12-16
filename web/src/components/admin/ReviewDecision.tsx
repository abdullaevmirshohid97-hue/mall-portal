"use client";
// Approve / send back with a reason, for one product in the review queue (F9).
import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { reviewAction, type ReviewFormState } from "@/server/review-actions";

/**
 * `seen`: the product's updatedAt as shown on this page (ISO); the server refuses if it changed since.
 * `kind="photo"`: a store interior photo (F51); `kind="promotion"`: a store promotion (F6).
 */
export function ReviewDecision({ id, seen, kind = "product" }: { id: string; seen?: string; kind?: "product" | "photo" | "promotion" }) {
  const t = useTranslations("review");
  const p = useTranslations("products");
  const c = useTranslations("catalog");
  const [state, action, pending] = useActionState<ReviewFormState, FormData>(reviewAction, { attempt: 0 });
  const [rejecting, setRejecting] = useState(false);

  const code = state.errors?._form ?? state.errors?.note;
  const error = !code
    ? undefined
    : code === "publishBlocked"
      ? p("errors.publishBlocked", { fields: (state.gaps ?? []).map((g) => p(`gap.${g}`)).join(", ") })
      : kind === "photo" && t.has(`photos.errors.${code}`)
        ? t(`photos.errors.${code}`)
      : t.has(`errors.${code}`)
        ? t(`errors.${code}`)
        : c.has(`errors.${code}`)
          ? c(`errors.${code}`)
          : c("errors.invalid");

  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="id" value={id} />
      {seen && <input type="hidden" name="seen" value={seen} />}
      {kind !== "product" && <input type="hidden" name="kind" value={kind} />}
      {error && (
        <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm font-semibold text-danger">
          {error}
        </p>
      )}
      {rejecting && (
        <label className="grid gap-1.5 text-sm font-semibold">
          {t("reason")}
          <textarea name="note" required minLength={3} maxLength={500} rows={3} autoFocus placeholder={kind === "photo" ? t("photos.reasonHint") : kind === "promotion" ? t("promotions.reasonHint") : t("reasonHint")} className="rounded-lg border border-line-strong bg-surface px-3 py-2 font-normal" />
        </label>
      )}
      <div className="flex flex-wrap gap-2">
        {rejecting ? (
          <>
            <button type="submit" name="decision" value="reject" disabled={pending} className="btn">
              {t("sendBack")}
            </button>
            <button type="button" onClick={() => setRejecting(false)} className="btn">
              {t("cancel")}
            </button>
          </>
        ) : (
          <>
            <button type="submit" name="decision" value="approve" disabled={pending} className="btn btn-primary">
              ✓ {t("approve")}
            </button>
            <button type="button" onClick={() => setRejecting(true)} className="btn">
              {t("reject")}
            </button>
          </>
        )}
      </div>
    </form>
  );
}
