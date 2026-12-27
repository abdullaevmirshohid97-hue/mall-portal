"use client";
// Cart and "my orders" links in the site header; the count comes from localStorage.
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCart } from "./useCart";

export function CartLink({ locale }: { locale: string }) {
  const t = useTranslations("shop");
  const cart = useCart();
  const n = cart.reduce((s, c) => s + c.qty, 0);
  return (
    <span className="flex items-center gap-1">
      <Link href={`/${locale}/orders`} className="rounded-full px-2 py-1.5 text-sm font-semibold text-ink-2 hover:text-ink" data-my-orders>
        {t("myOrders")}
      </Link>
      <Link href={`/${locale}/cart`} aria-label={t("cartCount", { n })} className="relative rounded-full bg-ink/6 px-3 py-1.5 text-sm font-bold" data-cart-link>
        {t("cart")}
        {n > 0 && <span className="ml-1.5 rounded-full bg-orange px-1.5 py-0.5 text-[11px] text-on-primary tabular-nums">{n}</span>}
      </Link>
    </span>
  );
}
