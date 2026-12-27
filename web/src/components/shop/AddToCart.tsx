"use client";
// "Savatga" under a product on the public store page (Stage 10): pick a size or
// colour, add one. Another store's cart is replaced only after the customer agrees.
import { useState } from "react";
import { useTranslations } from "next-intl";
import { addLine, writeCart, type CartItem, type PublicVariant } from "@/lib/cart";
import { formatUzs } from "@/lib/products";
import { useCart } from "./useCart";

export function AddToCart({ store, variants }: { store: string; variants: PublicVariant[] }) {
  const t = useTranslations("shop");
  const cart = useCart();
  const [pick, setPick] = useState(() => (variants.find((v) => v.state !== "out") ?? variants[0])?.id ?? "");
  const [added, setAdded] = useState(false);
  const v = variants.find((x) => x.id === pick);
  if (!v) return null;
  const inCart = cart.find((c) => c.variantId === v.id)?.qty ?? 0;
  const prices = new Set(variants.map((x) => x.priceUzs));

  const add = () => {
    const item: CartItem = { variantId: v.id, qty: 1, store };
    let next = addLine(cart, item);
    if (next === "otherStore") {
      if (!window.confirm(t("replaceCart"))) return;
      next = addLine(cart, item, true) as CartItem[];
    }
    writeCart(next);
    setAdded(true);
  };

  return (
    <div className="mt-2 grid gap-1.5" data-add-to-cart>
      {variants.length > 1 && (
        <select
          aria-label={t("variant")}
          value={v.id}
          onChange={(e) => {
            setPick(e.target.value);
            setAdded(false);
          }}
          className="w-full rounded-xl border border-ink/15 bg-surface px-2.5 py-1.5 text-sm"
        >
          {variants.map((x) => (
            <option key={x.id} value={x.id} disabled={x.state === "out"}>
              {x.label || t("standard")}
              {prices.size > 1 ? ` — ${formatUzs(x.priceUzs)}` : ""}
              {x.state === "out" ? ` (${t("out")})` : ""}
            </option>
          ))}
        </select>
      )}
      <button
        type="button"
        onClick={add}
        disabled={v.state === "out" || inCart >= 20}
        className="rounded-full bg-primary px-3 py-2 text-sm font-bold text-on-primary transition hover:bg-ink/85 disabled:opacity-40"
        data-add={v.id}
      >
        {v.state === "out" ? t("out") : inCart > 0 ? t("addMore", { n: inCart }) : t("add")}
      </button>
      {v.state === "low" && <p className="text-xs font-semibold text-warning">{t("low")}</p>}
      <p role="status" aria-live="polite" className="text-xs text-ink-3">
        {added ? t("added") : ""}
      </p>
    </div>
  );
}
