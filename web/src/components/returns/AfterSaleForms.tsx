"use client";
// The customer's controls after a collected order (Stage 12; F24, F25):
// ask to return lines, withdraw a request, rate the store.
// The photo is made smaller here (canvas -> JPEG), because server actions
// take at most 1 MB and phone photos are 3–8 MB; the server checks it again.
import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { RETURN_PHOTO_MAX_BYTES, RETURN_PHOTO_SIDE, RETURN_REASONS } from "@/lib/returns";
import { requestReturnAction, reviewAction, withdrawReturnAction, type ReturnFormState } from "@/server/return-actions";

const field = "mt-1 w-full rounded-xl border border-line bg-paper px-3 py-2 text-base";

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

/** Draws the picture at most RETURN_PHOTO_SIDE px wide/high as JPEG, lowering quality until it fits. */
async function shrink(file: File): Promise<File | null> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, RETURN_PHOTO_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const q of [0.85, 0.7, 0.55, 0.4]) {
      const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", q));
      if (blob && blob.size <= RETURN_PHOTO_MAX_BYTES) return new File([blob], "return.jpg", { type: "image/jpeg" });
    }
  } catch {
    // Not a picture the browser can read: the server will say so.
  }
  return null;
}

export type ReturnLine = { itemId: string; label: string; returnable: number };

export function ReturnRequestForm({ number, lines }: { number: string; lines: ReturnLine[] }) {
  const t = useTranslations("returns");
  const [open, setOpen] = useState(false);
  const [photoNote, setPhotoNote] = useState("");
  const [s, act, busy] = useActionState(requestReturnAction, { attempt: 0 } as ReturnFormState);
  const err = useErr();
  if (s.saved) return <p className="rounded-xl bg-success-soft p-3 text-sm font-semibold text-success">{t("sent")}</p>;
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="rounded-full border border-line px-4 py-2 text-sm font-bold" data-open-return>
        {t("ask")}
      </button>
    );
  }
  return (
    <form action={act} className="grid gap-3" data-return-form>
      <input type="hidden" name="number" value={number} />
      <fieldset className="grid gap-2">
        <legend className="text-sm font-semibold">{t("whichLines")}</legend>
        {lines.map((l) => (
          <label key={l.itemId} className="flex items-center justify-between gap-3 text-sm">
            <span>{l.label}</span>
            <select name={`qty_${l.itemId}`} defaultValue={lines.length === 1 ? String(l.returnable) : "0"} className="rounded-lg border border-line bg-paper px-2 py-1" disabled={l.returnable === 0}>
              {Array.from({ length: l.returnable + 1 }, (_, i) => (
                <option key={i} value={i}>
                  {i}
                </option>
              ))}
            </select>
          </label>
        ))}
        <Alert text={err(s.errors?.lines)} />
      </fieldset>
      <label className="text-sm font-semibold">
        {t("reason")}
        <select name="reason" required defaultValue="" className={field}>
          <option value="" disabled>
            —
          </option>
          {RETURN_REASONS.map((r) => (
            <option key={r} value={r}>
              {t(`reasons.${r}`)}
            </option>
          ))}
        </select>
        <Alert text={err(s.errors?.reason)} />
      </label>
      <label className="text-sm font-semibold">
        {t("description")}
        <textarea name="description" required minLength={10} maxLength={1000} rows={3} className={field} />
        <Alert text={err(s.errors?.description)} />
      </label>
      <label className="text-sm font-semibold">
        {t("photo")}
        <input
          type="file"
          name="photo"
          accept="image/jpeg,image/png,image/webp"
          className="mt-1 block text-sm"
          onChange={async (e) => {
            const input = e.currentTarget;
            const f = input.files?.[0];
            setPhotoNote("");
            if (!f || f.size <= RETURN_PHOTO_MAX_BYTES) return;
            const small = await shrink(f);
            const dt = new DataTransfer();
            if (small) dt.items.add(small);
            input.files = dt.files;
            setPhotoNote(small ? t("photoShrunk") : t("errors.imageBroken"));
          }}
        />
        <span className="mt-1 block text-xs font-normal text-ink-3">{photoNote || t("photoHint")}</span>
        <Alert text={err(s.errors?.photo)} />
      </label>
      <button disabled={busy} className="rounded-full bg-primary px-5 py-2.5 text-sm font-bold text-on-primary disabled:opacity-50">
        {busy ? t("sending") : t("send")}
      </button>
      <Alert text={err(s.errors?._form)} />
    </form>
  );
}

export function WithdrawReturn({ id }: { id: string }) {
  const t = useTranslations("returns");
  const [s, act, busy] = useActionState(withdrawReturnAction, { attempt: 0 } as ReturnFormState);
  const err = useErr();
  return (
    <form action={act} className="inline">
      <input type="hidden" name="id" value={id} />
      <button disabled={busy} className="text-sm font-semibold text-coral-ink underline-offset-4 hover:underline disabled:opacity-50">
        {t("withdraw")}
      </button>
      <Alert text={err(s.errors?._form)} />
    </form>
  );
}

export function ReviewForm({ number }: { number: string }) {
  const t = useTranslations("returns");
  const [rating, setRating] = useState(0);
  const [s, act, busy] = useActionState(reviewAction, { attempt: 0 } as ReturnFormState);
  const err = useErr();
  if (s.saved) return <p className="rounded-xl bg-success-soft p-3 text-sm font-semibold text-success">{t("thanks")}</p>;
  return (
    <form action={act} className="grid gap-3" data-review-form>
      <input type="hidden" name="number" value={number} />
      <fieldset>
        <legend className="text-sm font-semibold">{t("rate")}</legend>
        <div className="mt-1 flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="cursor-pointer text-3xl leading-none" title={t("stars", { n })}>
              <input type="radio" name="rating" value={n} className="sr-only" required onChange={() => setRating(n)} />
              <span aria-hidden="true" className={n <= rating ? "text-warning" : "text-ink/20"}>
                ★
              </span>
              <span className="sr-only">{t("stars", { n })}</span>
            </label>
          ))}
        </div>
        <Alert text={err(s.errors?.rating)} />
      </fieldset>
      <label className="text-sm font-semibold">
        {t("reviewBody")}
        <textarea name="body" maxLength={1000} rows={3} className={field} />
        <span className="mt-1 block text-xs font-normal text-ink-3">{t("reviewHint")}</span>
      </label>
      <button disabled={busy || rating === 0} className="rounded-[14px] bg-primary px-5 py-2.5 text-sm font-bold text-on-primary disabled:opacity-50">
        {t("sendReview")}
      </button>
      <Alert text={err(s.errors?._form)} />
    </form>
  );
}
