// Returns and reviews screens (Stage 12; PRD F24, F25):
//   * site: the after-sale block on a collected order, and the store's rating;
//   * cabinet: "Qaytarishlar" (rule + requests) and "Sharhlar" (replies);
//   * admin: the mall rule, all stores' returns, and the review queue.
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { pickText, type LocalizedText } from "@/lib/catalog";
import { formatPhone } from "@/lib/orders";
import { canReview } from "@/lib/permissions";
import { formatUzs } from "@/lib/products";
import { HTML_LANG, type Locale } from "@/lib/routing";
import { requireStaff } from "@/components/staff/require-staff";
import type { SiteCustomer } from "@/server/customer-auth";
import { orderActor } from "@/server/orders";
import * as returns from "@/server/returns";
import { PageHead } from "@/components/admin/pages";
import { NoStore, requireTenant } from "@/components/cabinet/pages";
import { ReturnRequestForm, ReviewForm, WithdrawReturn } from "./AfterSaleForms";
import { ApproveReturnForm, ModerateReviewForm, PolicyForm, RejectReturnForm, ReplyForm, RetryRefundButton } from "./StaffForms";

const TONE: Record<string, string> = {
  requested: "bg-sky/12 text-sky",
  approved: "bg-warning-soft text-warning",
  refunded: "bg-success-soft text-success",
  rejected: "bg-coral/10 text-coral-ink",
  withdrawn: "bg-ink/8 text-ink-2",
  pending: "bg-warning-soft text-warning",
  published: "bg-success-soft text-success",
  hidden: "bg-ink/8 text-ink-2",
};

function Stars({ n, label }: { n: number; label: string }) {
  return (
    <span className="text-warning" role="img" aria-label={label}>
      {"★".repeat(n)}
      <span className="text-ink/20">{"★".repeat(5 - n)}</span>
    </span>
  );
}

const dateFmt = (locale: Locale, time = false) =>
  new Intl.DateTimeFormat(HTML_LANG[locale], { dateStyle: "medium", ...(time ? { timeStyle: "short" } : {}), timeZone: "Asia/Tashkent" });

// ------------------------------------------------------------------ site

/** Under a collected order: return period, requests, and the review. */
export async function AfterSaleSection({ locale, customer, number }: { locale: Locale; customer: SiteCustomer; number: string }) {
  const info = await returns.customerAfterSale(customer, number);
  if (!info) return null;
  const t = await getTranslations("returns");
  const date = dateFmt(locale);
  const sum = (n: number) => `${formatUzs(n)} ${t("sum")}`;
  const canAsk = info.open && info.lines.some((l) => l.returnable > 0) && !info.returns.some((r) => r.status === "requested");
  const titleOf = new Map(info.lines.map((l) => [l.itemId, `${pickText(l.title as LocalizedText, locale)}${l.variantLabel ? ` · ${l.variantLabel}` : ""}`]));

  return (
    <>
      <section className="glass grid content-start gap-3 rounded-[22px] p-5" data-after-sale data-return-open={info.open}>
        <h2 className="text-lg font-extrabold">{t("title")}</h2>
        <p className="text-sm text-ink-2">{info.open ? t("until", { date: date.format(info.deadline), days: info.days }) : t("periodOver", { date: date.format(info.deadline) })}</p>
        {info.returns.length > 0 && (
          <ul className="grid gap-2" data-my-returns>
            {info.returns.map((r) => (
              <li key={r.id} className="grid gap-1 rounded-xl bg-ink/4 p-3 text-sm" data-return-status={r.status}>
                <p className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${TONE[r.status]}`}>{t(`status.${r.status}`)}</span>
                  <b className="tabular-nums">{sum(r.refundUzs)}</b>
                  <span className="text-ink-3">{date.format(r.createdAt)}</span>
                </p>
                <p className="text-ink-2">
                  {r.items.map((i) => `${(i.orderItemId && titleOf.get(i.orderItemId)) || "—"} × ${i.qty}`).join(", ")} · {t(`reasons.${r.reason}`)}
                </p>
                <p className="text-ink-2">{t(`customerHint.${r.status}`, { method: r.refundMethod ? t(`methodsShort.${r.refundMethod}`) : "" })}</p>
                {r.decisionNote && <p className="text-coral-ink">{r.decisionNote}</p>}
                {r.hasPhoto && (
                  <a href={`/api/returns/${r.id}/photo`} target="_blank" rel="noopener" className="font-semibold text-sky">
                    {t("photoLink")}
                  </a>
                )}
                {r.status === "requested" && <WithdrawReturn id={r.id} />}
              </li>
            ))}
          </ul>
        )}
        {canAsk && (
          <ReturnRequestForm
            number={number}
            lines={info.lines.map((l) => ({ itemId: l.itemId, label: titleOf.get(l.itemId) ?? "—", returnable: l.returnable }))}
          />
        )}
      </section>
      <section className="glass grid content-start gap-3 rounded-[22px] p-5" data-my-review>
        <h2 className="text-lg font-extrabold">{t("reviewTitle")}</h2>
        {info.review ? (
          <div className="grid gap-1 text-sm">
            <Stars n={info.review.rating} label={t("stars", { n: info.review.rating })} />
            {info.review.body && <p>{info.review.body}</p>}
            <p className="text-ink-3">{t(`reviewStatus.${info.review.status}`)}</p>
            {info.review.reply && <p className="rounded-xl bg-ink/4 p-3">{t("storeReply", { reply: info.review.reply })}</p>}
          </div>
        ) : (
          <ReviewForm number={number} />
        )}
      </section>
    </>
  );
}

/** Store page: average stars, the latest reviews with the store's replies, and the return rule. */
export async function StoreReviewsSection({ locale, storeId }: { locale: Locale; storeId: string }) {
  const t = await getTranslations("returns");
  const [rating, policy] = await Promise.all([returns.storeRating(storeId), returns.publicPolicy(storeId)]);
  const date = dateFmt(locale);
  const terms = [pickText(policy.mallTerms, locale), pickText(policy.storeTerms, locale)].filter(Boolean);
  return (
    <section className="mt-10 grid gap-4 lg:grid-cols-[1fr_340px]" data-store-reviews>
      <div className="glass grid content-start gap-4 rounded-[22px] p-5 sm:p-6">
        <div className="flex flex-wrap items-baseline gap-3">
          <h2 className="text-2xl font-extrabold tracking-[-0.02em]">{t("reviewsTitle")}</h2>
          {rating.average !== null ? (
            <p className="text-sm" data-rating={rating.average}>
              <b className="text-lg">{rating.average.toFixed(1)}</b> <Stars n={Math.round(rating.average)} label={t("stars", { n: rating.average })} /> · {t("reviewsCount", { n: rating.count })}
            </p>
          ) : (
            <p className="text-sm text-ink-3">{t("noReviews")}</p>
          )}
        </div>
        {rating.reviews.length > 0 && (
          <ul className="grid gap-3">
            {rating.reviews.map((r) => (
              <li key={r.id} className="grid gap-1 border-t border-line pt-3 text-sm">
                <p className="flex flex-wrap items-center gap-2">
                  <b>{r.authorName}</b>
                  <Stars n={r.rating} label={t("stars", { n: r.rating })} />
                  <span className="text-ink-3">{date.format(r.createdAt)}</span>
                </p>
                {r.body && <p>{r.body}</p>}
                {r.reply && <p className="rounded-xl bg-ink/4 p-3 text-ink-2">{t("storeReply", { reply: r.reply })}</p>}
              </li>
            ))}
          </ul>
        )}
      </div>
      <aside className="glass grid content-start gap-2 rounded-[22px] p-5 text-sm" data-return-policy={policy.days}>
        <h2 className="text-lg font-extrabold">{t("policyTitle")}</h2>
        <p>{t("policyDays", { n: policy.days })}</p>
        {terms.map((x, i) => (
          <p key={i} className="whitespace-pre-line text-ink-2">
            {x}
          </p>
        ))}
      </aside>
    </section>
  );
}

// ------------------------------------------------------------------ cabinet

export async function CabinetReturnsBody({ locale, filter }: { locale: Locale; filter: returns.StoreReturnFilter }) {
  const tenant = await requireTenant(locale);
  const w = await getTranslations("work");
  const t = await getTranslations("returns");
  const a = orderActor(tenant);
  if (!a) return <NoStore text={w("noStore")} />;
  if (!a.enabled) return <NoStore text={t("switchedOff")} />;
  const [list, policy] = await Promise.all([returns.listStoreReturns(a, filter), returns.storePolicy(a)]);
  const time = dateFmt(locale, true);
  const sum = (n: number) => `${formatUzs(n)} ${t("sum")}`;
  return (
    <section className="mx-auto max-w-6xl px-4 py-6 lg:px-6" data-returns-page>
      <PageHead title={t("cabinetTitle")} />
      <p className="mt-1 max-w-3xl text-sm text-ink-2">{t("cabinetIntro")}</p>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_340px]">
        <div>
          <div className="flex flex-wrap gap-3">
            {(["open", "done"] as const).map((f) => (
              <Link
                key={f}
                href={f === "open" ? `/${locale}/returns` : `/${locale}/returns?f=done`}
                aria-current={filter === f ? "page" : undefined}
                className={`rounded-full px-3 py-1 text-sm font-semibold ${filter === f ? "bg-primary text-on-primary" : "bg-ink/5 text-ink-2"}`}
              >
                {t(`f.${f}`)}
              </Link>
            ))}
          </div>
          {list.length === 0 ? (
            <p className="mt-4 rounded-[10px] border border-line bg-surface p-6 text-ink-2">{t(filter === "open" ? "emptyOpen" : "emptyDone")}</p>
          ) : (
            <ul className="mt-4 grid gap-4" data-return-list>
              {list.map((r) => (
                <li key={r.id} className="grid gap-4 rounded-[10px] border border-line bg-surface p-5 md:grid-cols-[1fr_240px]" data-return-row={r.order?.number ?? `S-${r.sale.seq}`} data-status={r.status}>
                  <div className="grid content-start gap-2 text-sm">
                    <p className="flex flex-wrap items-center gap-2">
                      <b className="font-mono text-lg">{r.order?.number ?? t("tillReceipt", { n: String(r.sale.seq) })}</b>
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${TONE[r.status]}`}>{t(`status.${r.status}`)}</span>
                      <span className="text-ink-3">{time.format(r.createdAt)}</span>
                    </p>
                    {r.order ? (
                      <p>
                        {r.order.contactName} · <a href={`tel:${r.order.contactPhone}`} className="font-semibold text-sky">{formatPhone(r.order.contactPhone)}</a>
                      </p>
                    ) : (
                      <p className="text-ink-2">{t("tillReturnBy", { name: r.staff?.name ?? "—" })}</p>
                    )}
                    <ul>
                      {r.items.map((i, k) => (
                        <li key={k}>
                          {i.saleItem.title}
                          {i.saleItem.variantLabel && <span className="text-ink-3"> · {i.saleItem.variantLabel}</span>} × <b>{i.qty}</b> · {sum(i.amountUzs)}
                        </li>
                      ))}
                    </ul>
                    <p>
                      <b>{t(`reasons.${r.reason}`)}</b> — {r.description}
                    </p>
                    {r.photoId && (
                      <a href={`/api/returns/${r.id}/photo`} target="_blank" rel="noopener" className="font-semibold text-sky">
                        {t("photoLink")}
                      </a>
                    )}
                    <p className="text-ink-2">
                      {t("refund")}: <b className="text-ink tabular-nums">{sum(r.refundUzs)}</b>
                      {r.refundMethod && <> · {t(`methodsShort.${r.refundMethod}`)}</>}
                      {r.restock !== null && <> · {t(r.restock ? "restocked" : "notRestocked")}</>}
                    </p>
                    {r.decisionNote && <p className="text-coral-ink">{r.decisionNote}</p>}
                  </div>
                  <div className="grid content-start gap-3">
                    {r.status === "requested" && r.order && (
                      <>
                        <ApproveReturnForm id={r.id} providerOk={r.providerOk} provider={r.order.provider} />
                        <RejectReturnForm id={r.id} />
                      </>
                    )}
                    {r.status === "approved" && (
                      <>
                        <p className="text-xs text-ink-2">{t(r.order?.provider === "payme" ? "waitPayme" : "waitProvider")}</p>
                        {r.order?.provider === "click" && <RetryRefundButton id={r.id} />}
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
        <aside className="grid content-start gap-3 rounded-[10px] border border-line bg-surface p-5">
          <h2 className="font-bold">{t("policyTitle")}</h2>
          <p className="text-sm text-ink-2">{t("mallMinimum", { n: policy.mallDays })}</p>
          <PolicyForm scope="store" days={policy.storeDays ?? policy.mallDays} minDays={policy.mallDays} terms={policy.storeTerms} />
        </aside>
      </div>
    </section>
  );
}

export async function CabinetReviewsBody({ locale }: { locale: Locale }) {
  const tenant = await requireTenant(locale);
  const w = await getTranslations("work");
  const t = await getTranslations("returns");
  if (!tenant.store) return <NoStore text={w("noStore")} />;
  const [list, rating] = await Promise.all([returns.listStoreReviews({ userId: tenant.session.userId, storeId: tenant.store.id }), returns.storeRating(tenant.store.id)]);
  const time = dateFmt(locale, true);
  return (
    <section className="mx-auto max-w-4xl px-4 py-6 lg:px-6" data-reviews-page>
      <PageHead title={t("reviewsTitle")} />
      <p className="mt-1 text-sm text-ink-2">
        {rating.average !== null ? (
          <>
            <b>{rating.average.toFixed(1)}</b> / 5 · {t("reviewsCount", { n: rating.count })}
          </>
        ) : (
          t("noReviews")
        )}{" "}
        · {t("reviewsIntro")}
      </p>
      {list.length === 0 ? (
        <p className="mt-6 rounded-[10px] border border-line bg-surface p-6 text-ink-2">{t("noReviews")}</p>
      ) : (
        <ul className="mt-6 grid gap-4">
          {list.map((r) => (
            <li key={r.id} className="grid gap-3 rounded-[10px] border border-line bg-surface p-5 text-sm" data-review-row={r.status}>
              <p className="flex flex-wrap items-center gap-2">
                <b>{r.authorName}</b>
                <Stars n={r.rating} label={t("stars", { n: r.rating })} />
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${TONE[r.status]}`}>{t(`reviewStatus.${r.status}`)}</span>
                <span className="text-ink-3">
                  {r.order.number} · {time.format(r.createdAt)}
                </span>
              </p>
              {r.body && <p>{r.body}</p>}
              {r.hideReason && <p className="text-coral-ink">{t("hiddenBecause", { reason: r.hideReason })}</p>}
              <ReplyForm id={r.id} reply={r.reply} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ------------------------------------------------------------------ admin

export async function AdminReturnsBody({ locale }: { locale: Locale }) {
  const s = await requireStaff("admin", locale);
  const t = await getTranslations("returns");
  if (!canReview(s.access)) return <NoStore text={t("forbidden")} />;
  const [policy, list] = await Promise.all([returns.mallPolicy(s.userId), returns.mallReturns(s.userId)]);
  const time = dateFmt(locale, true);
  const sum = (n: number) => `${formatUzs(n)} ${t("sum")}`;
  return (
    <section className="mx-auto max-w-6xl px-4 py-6 lg:px-6" data-admin-returns>
      <PageHead title={t("adminTitle")} />
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="overflow-x-auto rounded-[10px] border border-line bg-surface">
          {list.length === 0 ? (
            <p className="p-6 text-ink-2">{t("emptyOpen")}</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-left text-ink-3">
                <tr>
                  <th className="p-3">{t("col.store")}</th>
                  <th className="p-3">{t("col.order")}</th>
                  <th className="p-3">{t("col.reason")}</th>
                  <th className="p-3">{t("col.sum")}</th>
                  <th className="p-3">{t("col.status")}</th>
                  <th className="p-3">{t("col.time")}</th>
                </tr>
              </thead>
              <tbody>
                {list.map((r) => (
                  <tr key={r.id} className="border-t border-line">
                    <td className="p-3">{pickText(r.store.name as LocalizedText, locale)}</td>
                    <td className="p-3 font-mono">{r.order?.number ?? t("tillReceipt", { n: String(r.sale.seq) })}</td>
                    <td className="p-3">{t(`reasons.${r.reason}`)}</td>
                    <td className="p-3 tabular-nums">{sum(r.refundUzs)}</td>
                    <td className="p-3">
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${TONE[r.status]}`}>{t(`status.${r.status}`)}</span>
                    </td>
                    <td className="p-3 text-ink-3">{time.format(r.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <aside className="grid content-start gap-3 rounded-[10px] border border-line bg-surface p-5">
          <h2 className="font-bold">{t("mallPolicyTitle")}</h2>
          <p className="text-sm text-ink-2">{t("mallPolicyHint")}</p>
          <PolicyForm scope="mall" days={policy.mallDays} minDays={0} terms={policy.mallTerms} readOnly={s.role !== "superadmin"} />
        </aside>
      </div>
    </section>
  );
}

/** On the admin moderation page: reviews with words waiting to be published. */
export async function ReviewModerationSection({ locale }: { locale: Locale }) {
  const s = await requireStaff("admin", locale);
  const t = await getTranslations("returns");
  const queue = await returns.reviewQueue({ userId: s.userId, access: s.access });
  if (!queue) return null;
  const time = dateFmt(locale, true);
  return (
    <section className="mt-10" data-review-queue={queue.length}>
      <h2 className="text-xl font-bold">{t("queueTitle", { n: queue.length })}</h2>
      {queue.length === 0 ? (
        <p className="mt-3 rounded-[10px] border border-line bg-surface p-6 text-ink-2">{t("queueEmpty")}</p>
      ) : (
        <ul className="mt-3 grid gap-4">
          {queue.map((r) => (
            <li key={r.id} className="grid gap-4 rounded-[10px] border border-line bg-surface p-5 text-sm md:grid-cols-[1fr_280px]">
              <div className="grid content-start gap-1">
                <p className="flex flex-wrap items-center gap-2">
                  <b>{pickText(r.store.name as LocalizedText, locale)}</b>
                  <Stars n={r.rating} label={t("stars", { n: r.rating })} />
                  <span className="text-ink-3">
                    {r.authorName} · {time.format(r.createdAt)}
                  </span>
                </p>
                <p className="whitespace-pre-line">{r.body}</p>
              </div>
              <ModerateReviewForm id={r.id} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
