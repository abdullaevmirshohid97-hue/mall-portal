"use client";
// The customer's order page controls (Stage 10): pay, cancel, pickup QR, and
// emptying the cart once the order is placed.
import QRCode from "qrcode";
import { useActionState, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { readCart, writeCart } from "@/lib/cart";
import { cancelMyOrderAction, payOrderAction, type SiteFormState } from "@/server/order-actions";

function useErr() {
  const t = useTranslations("shop");
  return (code?: string) => (code ? (t.has(`errors.${code}`) ? t(`errors.${code}`) : t("errors.invalid")) : undefined);
}

export function PayButton({ locale, number, label }: { locale: string; number: string; label: string }) {
  const [s, act, busy] = useActionState(payOrderAction, { attempt: 0 } as SiteFormState);
  const err = useErr();
  return (
    <form action={act} className="grid gap-2" data-pay-order>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="number" value={number} />
      <button disabled={busy} className="rounded-[16px] bg-primary px-6 py-3 text-lg font-black text-on-primary shadow-[0_8px_20px_rgb(106_43_224/0.25)] disabled:opacity-50">
        {label}
      </button>
      {s.errors?._form && (
        <p role="alert" className="text-sm font-semibold text-coral-ink">
          {err(s.errors._form)}
        </p>
      )}
    </form>
  );
}

export function CancelMyOrder({ locale, number }: { locale: string; number: string }) {
  const t = useTranslations("shop");
  const [s, act, busy] = useActionState(cancelMyOrderAction, { attempt: 0 } as SiteFormState);
  const err = useErr();
  return (
    <form
      action={act}
      onSubmit={(e) => {
        if (!window.confirm(t("cancelConfirm"))) e.preventDefault();
      }}
      data-cancel-order
    >
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="number" value={number} />
      <button disabled={busy} className="text-sm font-semibold text-coral-ink underline-offset-4 hover:underline disabled:opacity-50">
        {t("cancelOrder")}
      </button>
      {s.errors?._form && (
        <p role="alert" className="mt-1 text-sm font-semibold text-coral-ink">
          {err(s.errors._form)}
        </p>
      )}
    </form>
  );
}

/** The pickup code as a QR: a counter's barcode scanner types it into the code field. */
export function PickupQr({ code, alt }: { code: string; alt: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    QRCode.toDataURL(code, { margin: 1, width: 240, errorCorrectionLevel: "M" })
      .then((d) => live && setSrc(d))
      .catch(() => live && setSrc(null));
    return () => {
      live = false;
    };
  }, [code]);
  return (
    <div className="grid size-[176px] place-items-center rounded-[16px] bg-white p-2">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- data URL drawn in the browser
        <img src={src} alt={alt} width={160} height={160} className="size-40 [image-rendering:pixelated]" />
      ) : (
        <span className="size-40 animate-pulse rounded-[8px] bg-ink/5" aria-hidden />
      )}
    </div>
  );
}

/**
 * On a fresh order's page (also after returning from Payme/Click): the lines it
 * took are no longer in the cart. Only for orders made in the last 30 minutes,
 * so an old order never empties a new cart.
 */
export function ClearCart({ createdAt, variantIds }: { createdAt: string; variantIds: string[] }) {
  const key = variantIds.join(",");
  useEffect(() => {
    if (Date.now() - Date.parse(createdAt) > 30 * 60_000) return;
    const gone = new Set(key.split(","));
    const cart = readCart();
    const left = cart.filter((c) => !gone.has(c.variantId));
    if (left.length !== cart.length) writeCart(left);
  }, [key, createdAt]);
  return null;
}
