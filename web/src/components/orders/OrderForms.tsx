"use client";
// Cabinet "Buyurtmalar" controls (Stage 10; F27): ready, hand over with the
// customer's code, cancel; and the 20-second poll that rings for a new order.
import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { inputClass } from "@/components/admin/fields";
import { HANDOVER_METHODS } from "@/lib/cart";
import { cancelOrderAction, handOverAction, markReadyAction, orderPulseAction, orderStepAction, type SiteFormState } from "@/server/order-actions";

function useErr() {
  const t = useTranslations("orders");
  return (code?: string) => (code ? (t.has(`errors.${code}`) ? t(`errors.${code}`) : t("errors.invalid")) : undefined);
}

function Alert({ text }: { text?: string }) {
  return text ? (
    <p role="alert" className="text-sm font-semibold text-coral-ink">
      {text}
    </p>
  ) : null;
}

export function ReadyButton({ id }: { id: string }) {
  const t = useTranslations("orders");
  const [s, act, busy] = useActionState(markReadyAction, { attempt: 0 } as SiteFormState);
  const err = useErr();
  return (
    <form action={act} className="grid gap-1" data-ready>
      <input type="hidden" name="id" value={id} />
      <button disabled={busy} className="rounded-full bg-primary px-4 py-2 text-sm font-bold text-on-primary disabled:opacity-50">
        {t("markReady")}
      </button>
      <Alert text={err(s.errors?._form)} />
    </form>
  );
}

/** The store's next extra step (F23): "Qabul qildik", "Yig'ilmoqda", "Yo'lda". */
export function StepButton({ id, step }: { id: string; step: string }) {
  const t = useTranslations("orders");
  const [s, act, busy] = useActionState(orderStepAction, { attempt: 0 } as SiteFormState);
  const err = useErr();
  return (
    <form action={act} className="grid gap-1" data-step={step}>
      <input type="hidden" name="id" value={id} />
      <button disabled={busy} className="rounded-full border border-ink px-4 py-2 text-sm font-bold disabled:opacity-50">
        → {t(`step.${step}`)}
      </button>
      <Alert text={err(s.errors?._form)} />
    </form>
  );
}

export function HandOverForm({ id, needsMethod }: { id: string; needsMethod: boolean }) {
  const t = useTranslations("orders");
  const [s, act, busy] = useActionState(handOverAction, { attempt: 0 } as SiteFormState);
  const err = useErr();
  return (
    <form action={act} className="grid gap-2" data-handover>
      <input type="hidden" name="id" value={id} />
      <label className="text-sm font-semibold">
        {t("code")}
        <input name="code" inputMode="numeric" autoComplete="off" pattern="[0-9]{6}" maxLength={6} required className={`${inputClass} tracking-[0.3em] tabular-nums`} />
      </label>
      {needsMethod && (
        <label className="text-sm font-semibold">
          {t("method")}
          <select name="method" required defaultValue="" className={inputClass}>
            <option value="" disabled>
              —
            </option>
            {HANDOVER_METHODS.map((m) => (
              <option key={m} value={m}>
                {t(`methods.${m}`)}
              </option>
            ))}
          </select>
        </label>
      )}
      <button disabled={busy} className="rounded-full bg-success px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
        {t("handOver")}
      </button>
      <Alert text={err(s.errors?.code ?? s.errors?.method ?? s.errors?._form)} />
    </form>
  );
}

export function CancelOrderForm({ id, refund = false }: { id: string; refund?: boolean }) {
  const t = useTranslations("orders");
  const [open, setOpen] = useState(false);
  const [s, act, busy] = useActionState(cancelOrderAction, { attempt: 0 } as SiteFormState);
  const err = useErr();
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-sm font-semibold text-coral-ink underline-offset-4 hover:underline">
        {t(refund ? "refundCancel" : "cancel")}
      </button>
    );
  }
  return (
    <form action={act} className="grid gap-2" data-cancel>
      <input type="hidden" name="id" value={id} />
      <label className="text-sm font-semibold">
        {t("reason")}
        <input name="reason" required minLength={3} maxLength={200} className={inputClass} />
      </label>
      <button disabled={busy} className="rounded-full bg-coral px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
        {t(refund ? "refundCancelConfirm" : "cancelConfirm")}
      </button>
      <Alert text={err(s.errors?.reason ?? s.errors?._form)} />
    </form>
  );
}

/** Rings (Web Audio beep, no file) and refreshes the list when a new paid or confirmed order arrives. */
export function OrderPulse({ newest }: { newest: string | null }) {
  const t = useTranslations("orders");
  const router = useRouter();
  const last = useRef(newest);
  const [note, setNote] = useState("");
  useEffect(() => {
    const id = window.setInterval(async () => {
      if (document.hidden) return;
      const p = await orderPulseAction().catch(() => null);
      if (!p?.newest || p.newest === last.current) return;
      if (last.current && p.newest > last.current) {
        beep();
        setNote(t("newOrder"));
      }
      last.current = p.newest;
      router.refresh();
    }, 20_000);
    return () => window.clearInterval(id);
  }, [router, t]);
  return (
    <p role="status" aria-live="polite" className="text-sm font-semibold text-success">
      {note}
    </p>
  );
}

function beep() {
  try {
    const ctx = new AudioContext();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.15, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.6);
  } catch {
    /* no audio: the text note is enough */
  }
}
