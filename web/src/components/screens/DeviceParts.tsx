"use client";
// Device side of a screen (Stage 5 A): the pairing form. Once paired, the
// player (Player.tsx) polls the playlist and sends an unpaired device back here.

import { useActionState, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { pairAction, type PairState } from "@/server/screen-actions";

export function PairForm({ locale }: { locale: string }) {
  const t = useTranslations("screens.device");
  const [state, action, pending] = useActionState<PairState, FormData>(pairAction, { attempt: 0 });
  const [code, setCode] = useState("");
  // A locked kiosk has no keyboard and cage shows no OS keyboard: the digits
  // can be typed on screen as well (Stage 5 B3).
  const press = (key: string) => setCode((c) => (key === "del" ? c.slice(0, -1) : c.replace(/\D/g, "").length < 8 ? c + key : c));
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
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="1234 5678"
          className="rounded-2xl border border-white/20 bg-white px-5 py-4 text-center text-[#0f1115] font-mono text-4xl tracking-[0.2em] tabular-nums"
        />
      </label>
      <div className="grid grid-cols-3 gap-2" data-pair-keypad>
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"].map((key, i) =>
          key ? (
            <button
              key={i}
              type="button"
              onClick={() => press(key)}
              aria-label={key === "del" ? t("erase") : key}
              className="rounded-2xl bg-white/10 py-4 font-mono text-2xl font-semibold active:bg-white/25"
            >
              {key === "del" ? "⌫" : key}
            </button>
          ) : (
            <span key={i} />
          ),
        )}
      </div>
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

/**
 * Screen pages are not a browser for visitors (Stage 5 B3): no long-press
 * menu, no text selection or image dragging, no zoom by Ctrl+wheel or keys.
 * Chromium's own lock (kiosk mode + managed policy) is in infra/kiosk.
 */
export function DeviceGuard() {
  useEffect(() => {
    const isField = (t: EventTarget | null) => t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement;
    const block = (e: Event) => {
      if (!isField(e.target)) e.preventDefault();
    };
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey) e.preventDefault();
    };
    const keys = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && ["+", "-", "=", "0", "p", "s", "o", "f", "u"].includes(e.key.toLowerCase())) e.preventDefault();
    };
    const opts = { capture: true } as const;
    document.addEventListener("contextmenu", block, opts);
    document.addEventListener("selectstart", block, opts);
    document.addEventListener("dragstart", block, opts);
    document.addEventListener("wheel", wheel, { capture: true, passive: false });
    document.addEventListener("keydown", keys, opts);
    return () => {
      document.removeEventListener("contextmenu", block, opts);
      document.removeEventListener("selectstart", block, opts);
      document.removeEventListener("dragstart", block, opts);
      document.removeEventListener("wheel", wheel, opts);
      document.removeEventListener("keydown", keys, opts);
    };
  }, []);
  return null;
}
