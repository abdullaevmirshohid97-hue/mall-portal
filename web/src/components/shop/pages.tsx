// Site pages of the customer (Stage 10; F23, F26, F27): sign-in, cart, my
// orders, one order. Everything here is private to the signed-in customer and
// never cached or indexed.
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { pickText, type LocalizedText } from "@/lib/catalog";
import { formatPhone } from "@/lib/orders";
import { formatUzs } from "@/lib/products";
import { HTML_LANG, type Locale } from "@/lib/routing";
import { getCustomer } from "@/server/customer-auth";
import { signOutAction } from "@/server/order-actions";
import * as orders from "@/server/orders";
import { CartView } from "./CartView";
import { LoginForm } from "./LoginForm";
import { CancelMyOrder, ClearCart, PayButton, PickupQr } from "./OrderButtons";
import { AfterSaleSection } from "@/components/returns/pages";

const TONE: Record<string, string> = {
  pending_payment: "bg-warning-soft text-warning",
  new: "bg-sky/12 text-sky",
  ready: "bg-success-soft text-success",
  picked_up: "bg-ink/8 text-ink-2",
  cancelled: "bg-coral/10 text-coral-ink",
};

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="relative z-[1] mx-auto w-full max-w-5xl px-4 py-8 sm:px-10">
      <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{title}</h1>
      <div className="mt-6">{children}</div>
    </div>
  );
}

const safeNext = (raw: string | undefined, locale: Locale) => (raw && /^\/(uz|cy|ru)\/[a-z0-9/_-]*$/i.test(raw) ? raw : `/${locale}/orders`);

export async function LoginBody({ locale, next }: { locale: Locale; next?: string }) {
  const t = await getTranslations("shop");
  const target = safeNext(next, locale);
  if (await getCustomer()) redirect(target);
  return (
    <Panel title={t("loginTitle")}>
      <div className="glass max-w-md rounded-[22px] p-6">
        <p className="mb-4 text-sm text-ink-2">{t("loginIntro")}</p>
        <LoginForm locale={locale} next={target} />
      </div>
    </Panel>
  );
}

export async function CartBody({ locale }: { locale: Locale }) {
  const t = await getTranslations("shop");
  const c = await getCustomer();
  return (
    <Panel title={t("cart")}>
      <CartView locale={locale} customer={c ? { name: c.name ?? "", phone: formatPhone(c.phone) } : null} />
    </Panel>
  );
}

export async function OrdersBody({ locale }: { locale: Locale }) {
  const t = await getTranslations("shop");
  const c = await getCustomer();
  if (!c) redirect(`/${locale}/login?next=${encodeURIComponent(`/${locale}/orders`)}`);
  const list = await orders.listCustomerOrders(c);
  const time = new Intl.DateTimeFormat(HTML_LANG[locale], { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tashkent" });
  return (
    <Panel title={t("myOrders")}>
      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm text-ink-2">
        <span>{formatPhone(c.phone)}</span>
        <Link href={`/${locale}/profile`} className="font-semibold text-sky underline-offset-4 hover:underline" data-profile-link>
          {t("profile.title")}
        </Link>
        <form action={signOutAction}>
          <input type="hidden" name="locale" value={locale} />
          <button className="font-semibold text-sky underline-offset-4 hover:underline">{t("signOut")}</button>
        </form>
      </div>
      {list.length === 0 ? (
        <p className="glass rounded-[22px] p-6 text-ink-2">{t("noOrders")}</p>
      ) : (
        <ul className="glass divide-y divide-line rounded-[22px]" data-orders>
          {list.map((o) => (
            <li key={o.number}>
              <Link href={`/${locale}/orders/${o.number}`} className="flex flex-wrap items-center gap-3 px-5 py-4 hover:bg-ink/3">
                <span className="font-mono font-bold">{o.number}</span>
                <span className="flex-1 text-sm text-ink-2">{pickText(o.store.name as LocalizedText, locale)} · {time.format(o.createdAt)}</span>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${TONE[o.status]}`}>{t(`status.${o.status}`)}</span>
                <b className="w-32 text-right tabular-nums">
                  {formatUzs(o.totalUzs)} {t("sum")}
                </b>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export async function OrderBody({ locale, number }: { locale: Locale; number: string }) {
  const t = await getTranslations("shop");
  const c = await getCustomer();
  if (!c) redirect(`/${locale}/login?next=${encodeURIComponent(`/${locale}/orders/${number}`)}`);
  const o = await orders.getCustomerOrder(c, number);
  if (!o) {
    return (
      <Panel title={t("orderTitle", { number })}>
        <p className="glass rounded-[22px] p-6 text-ink-2">{t("errors.notFound")}</p>
      </Panel>
    );
  }
  const time = new Intl.DateTimeFormat(HTML_LANG[locale], { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tashkent" });
  const sum = (n: number) => `${formatUzs(n)} ${t("sum")}`;
  const payable = o.status === "pending_payment" && o.payMode === "online";

  return (
    <Panel title={t("orderTitle", { number: o.number })}>
      {o.status !== "cancelled" && <ClearCart createdAt={o.createdAt.toISOString()} variantIds={o.items.map((i) => i.variantId)} />}
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]" data-order={o.number} data-status={o.status}>
        <section className="glass grid content-start gap-4 rounded-[22px] p-5 sm:p-6">
          <p className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-3 py-1 text-sm font-bold ${TONE[o.status]}`}>{t(o.status === "picked_up" && o.fulfilment === "delivery" ? "status.delivered" : `status.${o.status}`)}</span>
            {o.step && <span className="rounded-full bg-ink/8 px-3 py-1 text-sm font-bold" data-order-step={o.step}>{t(`step.${o.step}`)}</span>}
            <span className="text-sm text-ink-2">{t(`statusHint.${o.status}`, { until: time.format(o.reservedUntil) })}</span>
          </p>
          <ul className="divide-y divide-line">
            {o.items.map((i) => (
              <li key={i.id} className="flex gap-3 py-2.5">
                <span className="flex-1">
                  <b>{pickText(i.title as LocalizedText, locale)}</b>
                  {i.variantLabel && <span className="text-sm text-ink-3"> · {i.variantLabel}</span>}
                  <span className="text-sm text-ink-3"> × {i.qty}</span>
                </span>
                <span className="tabular-nums">{sum(i.lineUzs)}</span>
              </li>
            ))}
          </ul>
          <dl className="grid grid-cols-[1fr_auto] gap-y-1 text-sm tabular-nums">
            <dt className="text-ink-2">{t("subtotal")}</dt>
            <dd>{sum(o.subtotalUzs)}</dd>
            {o.discountUzs > 0 && (
              <>
                <dt className="text-ink-2">{t("discount")}</dt>
                <dd className="text-success">−{sum(o.discountUzs)}</dd>
              </>
            )}
            <dt className="pt-1 text-base font-extrabold">{t("total")}</dt>
            <dd className="pt-1 text-base font-extrabold">{sum(o.totalUzs)}</dd>
          </dl>
          <p className="text-sm text-ink-2">
            {t(o.fulfilment === "delivery" ? "delivery" : "pickup")} · {o.payMode === "online" ? t(`providers.${o.provider}`) : t("payOnPickup")}
            {o.deliveryAddress && <> · {o.deliveryAddress}</>}
          </p>
          <p className="text-sm text-ink-2">
            {pickText(o.store.name as LocalizedText, locale)}
            {o.store.unit && <> · {o.store.unit}</>}
            {o.store.phone && <> · {o.store.phone}</>}
          </p>
          {o.receiptUrl && (
            <a href={o.receiptUrl} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-sky underline-offset-4 hover:underline" data-receipt>
              {t("receipt")}
            </a>
          )}
          {o.cancelReason && <p className="text-sm text-coral-ink">{t("cancelReason", { reason: t.has(`cancelReasons.${o.cancelReason}`) ? t(`cancelReasons.${o.cancelReason}`) : o.cancelReason })}</p>}
        </section>

        <aside className="grid content-start gap-4">
          {payable && (
            <div className="glass grid gap-2 rounded-[22px] p-5">
              <PayButton locale={locale} number={o.number} label={t("payNow", { sum: sum(o.totalUzs) })} />
              <p className="text-xs text-ink-3">{t("payUntil", { until: time.format(o.reservedUntil) })}</p>
            </div>
          )}
          {o.pickupCode && o.fulfilment === "pickup" && (
            <div className="glass grid justify-items-center gap-3 rounded-[22px] p-5 text-center" data-pickup>
              <p className="text-sm font-semibold">{t("pickupCode")}</p>
              <p className="font-mono text-4xl font-extrabold tracking-[0.3em]" data-pickup-code>
                {o.pickupCode}
              </p>
              <PickupQr code={o.pickupCode} alt={t("pickupCode")} />
              <p className="text-xs text-ink-3">{t("pickupHint")}</p>
            </div>
          )}
          {!o.paidAt && (o.status === "pending_payment" || o.status === "new") && (
            <div className="px-2">
              <CancelMyOrder locale={locale} number={o.number} />
            </div>
          )}
          {o.status === "picked_up" && <AfterSaleSection locale={locale} customer={c} number={o.number} />}
          <Link href={`/${locale}/orders`} className="px-2 text-sm font-semibold text-sky underline-offset-4 hover:underline">
            ← {t("myOrders")}
          </Link>
        </aside>
      </div>
    </Panel>
  );
}
