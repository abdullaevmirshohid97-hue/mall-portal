"use client";
// Device side of a screen (Stage 5 A): the pairing form and the heartbeat that
// sends an unpaired device back to it.

import { useActionState, useEffect } from "react";
import { useTranslations } from "next-intl";
import { pairAction, type PairState } from "@/server/screen-actions";

export function PairForm({ locale }: { locale: string }) {
  const t = useTranslations("screens.device");
  const [state, action, pending] = useActionState<PairState, FormData>(pairAction, { attempt: 0 });
  return (
    <form action={action} key={state.attempt} className="grid w-full max-w-md gap-5">
      <input type="hidden" name="locale" value={locale} />
      <label className="grid gap-2 text-left text-sm font-semibold">
        {t("code")}
        <input
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          required
          maxLength={9}
          placeholder="1234 5678"
          className="rounded-2xl border border-white/20 bg-white px-5 py-4 text-center text-[#0f1115] font-mono text-4xl tracking-[0.2em] tabular-nums"
        />
      </label>
      {state.error && (
        <p role="alert" className="rounded-xl bg-coral/10 px-4 py-3 text-sm font-semibold text-coral-ink">
          {t(`errors.${state.error}`)}
        </p>
      )}
      <button type="submit" disabled={pending} className="btn btn-primary w-full text-base">
        {t("pair")}
      </button>
    </form>
  );
}

/** Asks every 60 s whether this device is still paired; reloads to the pairing page if not. */
export function Heartbeat() {
  useEffect(() => {
    const tick = async () => {
      try {
        const r = await fetch("/api/screen/state", { cache: "no-store" });
        if (r.status === 401) window.location.reload();
      } catch {
        // Offline: keep showing what we have (Stage 5 B plays from the cache).
      }
    };
    const id = window.setInterval(tick, 60_000);
    return () => window.clearInterval(id);
  }, []);
  return null;
}
