// Cabinet "Buyurtmalar" (Stage 10; PRD F27): the store's orders from the site.
// Open ones first (oldest at the top, as a queue), then the finished ones.
// Pay-at-pickup orders take the money at hand-over and land in the sales ledger.
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { pickText, type LocalizedText } from "@/lib/catalog";
import { formatPhone, nextStep } from "@/lib/orders";
import { formatUzs } from "@/lib/products";
import { HTML_LANG, type Locale } from "@/lib/routing";
import { storeFiscalProblems } from "@/server/fiscal";
import * as orders from "@/server/orders";
import { NoStore, requireTenant } from "@/components/cabinet/pages";
import { PageHead } from "@/components/admin/pages";
import { CancelOrderForm, HandOverForm, OrderPulse, ReadyButton, StepButton } from "./OrderForms";

const TONE: Record<string, string> = {
  pending_payment: "bg-warning-soft text-warning",
  new: "bg-sky/12 text-sky",
  ready: "bg-success-soft text-success",
  picked_up: "bg-ink/8 text-ink-2",
  cancelled: "bg-coral/10 text-coral-ink",
};

export async function CabinetOrdersBody({ locale, filter }: { locale: Locale; filter: orders.StoreOrderFilter }) {
  const tenant = await requireTenant(locale);
  const w = await getTranslations("work");
  const t = await getTranslations("orders");
  const a = orders.orderActor(tenant);
  if (!a) return <NoStore text={w("noStore")} />;
  if (!a.enabled) return <NoStore text={t("switchedOff")} />;
  const [list, pulse, receipts, steps] = await Promise.all([orders.listStoreOrders(a, filter), orders.storeOrderPulse(a), storeFiscalProblems(a.storeId), orders.storeOrderSteps(a)]);
  const time = new Intl.DateTimeFormat(HTML_LANG[locale], { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Tashkent" });
  const sum = (n: number) => `${formatUzs(n)} ${t("sum")}`;

  return (
    <section className="mx-auto max-w-6xl px-4 py-6 lg:px-6" data-orders-page>
      <PageHead title={t("title")} />
      <p className="mt-1 max-w-3xl text-sm text-ink-2">{t("intro")}</p>
      {receipts.length > 0 && (
        <div role="alert" className="mt-4 rounded-[10px] border border-warning/40 bg-warning-soft p-4 text-sm" data-fiscal-problems={receipts.length}>
          <p className="font-bold">{t("fiscalProblems", { n: receipts.length })}</p>
          <p className="mt-1 text-ink-2">{t("fiscalProblemsHint")}</p>
          <ul className="mt-2 font-mono text-xs">
            {receipts.slice(0, 10).map((r) => (
              <li key={r.id}>
                {r.order.number} · {t(`fiscalStatus.${r.status}`)}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {(["open", "done"] as const).map((f) => (
          <Link
            key={f}
            href={f === "open" ? `/${locale}/orders` : `/${locale}/orders?f=done`}
            aria-current={filter === f ? "page" : undefined}
            className={`rounded-full px-3 py-1 text-sm font-semibold ${filter === f ? "bg-primary text-on-primary" : "bg-ink/5 text-ink-2"}`}
          >
            {t(`f.${f}`)}
            {f === "open" && pulse.waiting > 0 && ` · ${pulse.waiting}`}
          </Link>
        ))}
        <OrderPulse newest={pulse.newest} />
      </div>

      {list.length === 0 ? (
        <p className="mt-6 rounded-[10px] border border-line bg-surface p-6 text-ink-2">{t(filter === "open" ? "emptyOpen" : "emptyDone")}</p>
      ) : (
        <ul className="mt-6 grid gap-4" data-order-list>
          {list.map((o) => (
            <li key={o.id} className="grid gap-4 rounded-[10px] border border-line bg-surface p-5 md:grid-cols-[1fr_260px]" data-order-row={o.number} data-status={o.status}>
              <div className="grid content-start gap-2">
                <p className="flex flex-wrap items-center gap-2">
                  <b className="font-mono text-lg">{o.number}</b>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${TONE[o.status]}`}>{t(o.status === "picked_up" && o.fulfilment === "delivery" ? "status.delivered" : `status.${o.status}`)}</span>
                  {o.step && <span className="rounded-full bg-ink/8 px-2.5 py-0.5 text-xs font-bold" data-order-step={o.step}>{t(`step.${o.step}`)}</span>}
                  <span className="text-sm text-ink-3">{time.format(o.createdAt)}</span>
                </p>
                <p className="text-sm">
                  {o.contactName} · <a href={`tel:${o.contactPhone}`} className="font-semibold text-sky">{formatPhone(o.contactPhone)}</a>
                </p>
                <ul className="text-sm">
                  {o.items.map((i) => (
                    <li key={i.id}>
                      {pickText(i.title as LocalizedText, locale)}
                      {i.variantLabel && <span className="text-ink-3"> · {i.variantLabel}</span>} × <b>{i.qty}</b>
                    </li>
                  ))}
                </ul>
                <p className="text-sm text-ink-2">
                  <b className="text-ink tabular-nums">{sum(o.totalUzs)}</b> · {t(o.fulfilment === "delivery" ? "delivery" : "pickup")} ·{" "}
                  {o.paidAt ? t("paidOnline", { provider: t(`providers.${o.provider}`) }) : o.payMode === "online" ? t("awaitingPayment") : t("payAtPickup")}
                </p>
                {o.deliveryAddress && <p className="text-sm">📍 {o.deliveryAddress}</p>}
                {o.note && <p className="rounded-lg bg-ink/4 px-3 py-2 text-sm">{o.note}</p>}
                {o.cancelReason && <p className="text-sm text-coral-ink">{t("cancelReason", { reason: t.has(`cancelReasons.${o.cancelReason}`) ? t(`cancelReasons.${o.cancelReason}`) : o.cancelReason })}</p>}
              </div>
              <div className="grid content-start gap-3">
                {nextStep(o, steps) && <StepButton id={o.id} step={nextStep(o, steps)!} />}
                {o.status === "new" && <ReadyButton id={o.id} />}
                {o.status === "ready" && <HandOverForm id={o.id} needsMethod={o.payMode !== "online"} />}
                {(o.paidAt ? o.provider === "click" && ["new", "ready"].includes(o.status) : ["pending_payment", "new", "ready"].includes(o.status)) && <CancelOrderForm id={o.id} refund={!!o.paidAt} />}
                {o.paidAt && o.provider !== "click" && ["new", "ready"].includes(o.status) && <p className="text-xs text-ink-3">{t(o.provider === "payme" ? "paidNoCancel" : "paidNoCancelManual")}</p>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
