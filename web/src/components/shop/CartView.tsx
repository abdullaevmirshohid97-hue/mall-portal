"use client";
// The cart page (Stage 10; F26): lines priced by the server, quantities, promo
// code, then the checkout form for a signed-in customer. The browser only keeps
// variant ids and quantities; every sum shown here comes from quoteAction.
import Link from "next/link";
import { useActionState, useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Field, inputClass } from "@/components/admin/fields";
import { pickText, type TextLocale } from "@/lib/catalog";
import { setLineQty, writeCart, MAX_LINE_QTY } from "@/lib/cart";
import { formatUzs } from "@/lib/products";
import { placeOrderAction, quoteAction, type SiteFormState } from "@/server/order-actions";
import { useCart } from "./useCart";

type QuoteResult = Awaited<ReturnType<typeof quoteAction>>;

export function CartView({ locale, customer }: { locale: TextLocale; customer: { name: string; phone: string } | null }) {
  const t = useTranslations("shop");
  const cart = useCart();
  const [promoInput, setPromoInput] = useState("");
  const [promo, setPromo] = useState("");
  const [result, setResult] = useState<{ key: string; r: QuoteResult } | null>(null);
  const linesJson = useMemo(() => JSON.stringify(cart.map(({ variantId, qty }) => ({ variantId, qty }))), [cart]);
  const key = `${linesJson}|${promo}`;

  useEffect(() => {
    if (linesJson === "[]") return;
    let live = true;
    quoteAction(JSON.parse(linesJson), promo).then((r) => live && setResult({ key: `${linesJson}|${promo}`, r }));
    return () => {
      live = false;
    };
  }, [linesJson, promo]);

  const err = (code?: string) => (code ? (t.has(`errors.${code}`) ? t(`errors.${code}`) : t("errors.invalid")) : undefined);
  const sum = (n: number) => `${formatUzs(n)} ${t("sum")}`;

  if (cart.length === 0) {
    return (
      <div className="glass rounded-[22px] p-6" data-cart-empty>
        <p className="text-ink-2">{t("empty")}</p>
        <Link href={`/${locale}/stores`} className="mt-3 inline-block font-semibold text-sky underline-offset-4 hover:underline">
          {t("toStores")}
        </Link>
      </div>
    );
  }

  const r = result?.r;
  const loading = result?.key !== key;
  if (r && !r.ok) {
    return (
      <div className="glass grid gap-3 rounded-[22px] p-6" role="alert" data-cart-error={r.error}>
        <p>{err(r.error)}</p>
        <button type="button" onClick={() => writeCart([])} className="justify-self-start rounded-full bg-primary px-4 py-2 text-sm font-bold text-on-primary">
          {t("clearCart")}
        </button>
      </div>
    );
  }
  const q = r?.ok ? r.quote : null;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]" aria-busy={loading} data-cart>
      <section className="glass rounded-[22px] p-4 sm:p-6">
        {q && (
          <p className="text-sm text-ink-2">
            {t("fromStore")}{" "}
            <Link href={`/${locale}/stores/${q.storeSlug}`} className="font-bold text-ink underline-offset-4 hover:underline">
              {pickText(q.storeName, locale)}
            </Link>
          </p>
        )}
        <ul className="mt-3 divide-y divide-line">
          {cart.map((c) => {
            const l = q?.lines.find((x) => x.variantId === c.variantId);
            return (
              <li key={c.variantId} className="flex flex-wrap items-center gap-3 py-3" data-cart-line={c.variantId}>
                <div className="min-w-0 flex-1">
                  <p className="font-bold">{l ? pickText(l.title, locale) : "…"}</p>
                  {l?.variantLabel && <p className="text-sm text-ink-3">{l.variantLabel}</p>}
                  {l?.state === "out" && <p className="text-sm font-semibold text-coral-ink">{t("lineOut")}</p>}
                  {l?.state === "low" && <p className="text-sm font-semibold text-warning">{t("low")}</p>}
                </div>
                <div className="flex items-center gap-1" role="group" aria-label={t("qty")}>
                  <button type="button" aria-label={t("less")} onClick={() => writeCart(setLineQty(cart, c.variantId, c.qty - 1))} className="size-8 rounded-full bg-ink/6 font-bold">
                    −
                  </button>
                  <span className="w-8 text-center tabular-nums" data-qty>
                    {c.qty}
                  </span>
                  <button type="button" aria-label={t("more")} disabled={c.qty >= MAX_LINE_QTY} onClick={() => writeCart(setLineQty(cart, c.variantId, c.qty + 1))} className="size-8 rounded-full bg-ink/6 font-bold disabled:opacity-40">
                    +
                  </button>
                </div>
                <p className="w-32 text-right font-bold tabular-nums">{l ? sum(l.lineUzs) : ""}</p>
                <button type="button" onClick={() => writeCart(setLineQty(cart, c.variantId, 0))} className="text-sm text-ink-3 hover:text-coral-ink">
                  {t("remove")}
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <aside className="grid content-start gap-4">
        <div className="glass grid gap-3 rounded-[22px] p-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setPromo(promoInput.trim().toUpperCase());
            }}
            className="flex gap-2"
          >
            <input
              value={promoInput}
              onChange={(e) => setPromoInput(e.target.value)}
              placeholder={t("promoPlaceholder")}
              aria-label={t("promo")}
              maxLength={20}
              className="min-w-0 flex-1 rounded-xl border border-ink/15 bg-surface px-3 py-2 text-sm uppercase"
            />
            <button className="rounded-full bg-ink/8 px-4 text-sm font-bold">{t("apply")}</button>
          </form>
          {q?.promo && <p className={`text-sm font-semibold ${q.promo.ok ? "text-success" : "text-coral-ink"}`}>{q.promo.ok ? t("promoOk", { code: q.promo.code }) : err(q.promo.error)}</p>}
          {q && (
            <dl className="grid grid-cols-[1fr_auto] gap-y-1 text-sm tabular-nums">
              <dt className="text-ink-2">{t("subtotal")}</dt>
              <dd>{sum(q.subtotalUzs)}</dd>
              {q.discountUzs > 0 && (
                <>
                  <dt className="text-ink-2">{t("discount")}</dt>
                  <dd className="text-success">−{sum(q.discountUzs)}</dd>
                </>
              )}
              <dt className="pt-2 text-base font-extrabold">{t("total")}</dt>
              <dd className="pt-2 text-base font-extrabold" data-total={q.totalUzs}>
                {sum(q.totalUzs)}
              </dd>
            </dl>
          )}
        </div>

        {q &&
          (customer ? (
            <Checkout locale={locale} cart={linesJson} promo={q.promo?.ok ? q.promo.code : ""} quote={q} customer={customer} blocked={loading || q.lines.some((l) => l.state === "out")} />
          ) : (
            <div className="glass grid gap-3 rounded-[22px] p-5">
              <p className="text-sm text-ink-2">{t("signInToOrder")}</p>
              <Link href={`/${locale}/login?next=${encodeURIComponent(`/${locale}/cart`)}`} className="rounded-full bg-primary px-5 py-2.5 text-center font-bold text-on-primary" data-cart-signin>
                {t("signIn")}
              </Link>
            </div>
          ))}
      </aside>
    </div>
  );
}

type Q = Extract<QuoteResult, { ok: true }>["quote"];

function Checkout({ locale, cart, promo, quote, customer, blocked }: { locale: string; cart: string; promo: string; quote: Q; customer: { name: string; phone: string }; blocked: boolean }) {
  const t = useTranslations("shop");
  const [s, act, busy] = useActionState(placeOrderAction, { attempt: 0 } as SiteFormState);
  const [fulfilment, setFulfilment] = useState<"pickup" | "delivery">(quote.canPickup ? "pickup" : "delivery");
  // No online payment without full receipt data on every line (Stage 11, F30).
  const online = quote.providers.length > 0 && quote.fiscalOk;
  const [payMode, setPayMode] = useState<"online" | "on_pickup">(online ? "online" : "on_pickup");
  const mode = fulfilment === "delivery" ? "online" : payMode;
  const err = (code?: string) => (code ? (t.has(`errors.${code}`) ? t(`errors.${code}`) : t("errors.invalid")) : undefined);
  const v = s.values ?? {};
  const radio = "flex items-center gap-2 rounded-xl border border-ink/12 px-3 py-2 text-sm has-[:checked]:border-ink has-[:checked]:bg-ink/5";

  if (!quote.canPickup && !quote.canDelivery) return <p className="glass rounded-[22px] p-5 text-sm">{t("errors.notOffered")}</p>;

  return (
    <form action={act} className="glass grid gap-4 rounded-[22px] p-5" data-checkout>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="cart" value={cart} />
      <input type="hidden" name="promoCode" value={promo} />
      <Field name="name" label={t("name")} error={err(s.errors?.name)}>
        {(p) => <input {...p} name="name" required maxLength={80} autoComplete="name" defaultValue={v.name ?? customer.name} className={inputClass} />}
      </Field>
      <Field name="phone" label={t("contactPhone")} error={err(s.errors?.phone)}>
        {(p) => <input {...p} name="phone" type="tel" required autoComplete="tel" defaultValue={v.phone ?? customer.phone} className={inputClass} />}
      </Field>

      <fieldset className="grid gap-2">
        <legend className="text-sm font-semibold">{t("fulfilment")}</legend>
        {quote.canPickup && (
          <label className={radio}>
            <input type="radio" name="fulfilment" value="pickup" checked={fulfilment === "pickup"} onChange={() => setFulfilment("pickup")} />
            {t("pickup")}
          </label>
        )}
        {quote.canDelivery && online && (
          <label className={radio}>
            <input type="radio" name="fulfilment" value="delivery" checked={fulfilment === "delivery"} onChange={() => setFulfilment("delivery")} />
            {t("delivery")}
          </label>
        )}
        {err(s.errors?.fulfilment) && <p className="text-xs font-semibold text-coral-ink">{err(s.errors?.fulfilment)}</p>}
      </fieldset>
      {fulfilment === "delivery" && (
        <Field name="address" label={t("address")} hint={t("deliveryHint")} error={err(s.errors?.address)}>
          {(p) => <textarea {...p} name="address" required minLength={5} maxLength={300} rows={2} defaultValue={v.address} className={inputClass} />}
        </Field>
      )}

      <fieldset className="grid gap-2">
        <legend className="text-sm font-semibold">{t("payment")}</legend>
        {online && (
          <label className={radio}>
            <input type="radio" name="payMode" value="online" checked={mode === "online"} onChange={() => setPayMode("online")} />
            {t("payOnline")}
          </label>
        )}
        {fulfilment === "pickup" && (
          <label className={radio}>
            <input type="radio" name="payMode" value="on_pickup" checked={mode === "on_pickup"} onChange={() => setPayMode("on_pickup")} />
            {t("payOnPickup")}
          </label>
        )}
        {err(s.errors?.payMode) && <p className="text-xs font-semibold text-coral-ink">{err(s.errors?.payMode)}</p>}
      </fieldset>
      {mode === "online" && (
        <fieldset className="grid gap-2">
          <legend className="text-sm font-semibold">{t("provider")}</legend>
          {quote.providers.map((p, i) => (
            <label key={p} className={radio}>
              <input type="radio" name="provider" value={p} defaultChecked={(v.provider || quote.providers[0]) === p || (!v.provider && i === 0)} />
              {t(`providers.${p}`)}
            </label>
          ))}
          {err(s.errors?.provider) && <p className="text-xs font-semibold text-coral-ink">{err(s.errors?.provider)}</p>}
        </fieldset>
      )}
      {mode === "on_pickup" && <p className="text-xs text-ink-3">{t("onPickupHint")}</p>}
      {quote.providers.length > 0 && !quote.fiscalOk && <p className="text-xs text-ink-3">{t("noOnlineFiscal")}</p>}

      <Field name="note" label={t("note")} error={err(s.errors?.note)}>
        {(p) => <textarea {...p} name="note" maxLength={500} rows={2} defaultValue={v.note} className={inputClass} />}
      </Field>
      {s.errors?._form && (
        <p role="alert" className="rounded-xl bg-coral/10 px-4 py-3 text-sm font-semibold text-coral-ink">
          {err(s.errors._form)}
        </p>
      )}
      {s.errors?.promoCode && <p className="text-sm font-semibold text-coral-ink">{err(s.errors.promoCode)}</p>}
      <button disabled={busy || blocked} className="rounded-[16px] bg-primary px-6 py-3 text-lg font-black text-on-primary shadow-[0_8px_20px_rgb(106_43_224/0.25)] disabled:opacity-50" data-place-order>
        {mode === "online" ? t("placeAndPay") : t("place")}
      </button>
      <p className="text-xs text-ink-3">{mode === "online" ? t("holdOnline") : t("holdPickup")}</p>
    </form>
  );
}
