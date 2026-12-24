// Promotion pages (Stage 4 A; PRD F6): store cabinet, mall admin and the public
// site. Route files only unwrap params; these bodies read the session or the
// database, so they render per request inside Suspense.
import { TrackEvent } from "@/components/site/Tracker";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { pickText, type LocalizedText } from "@/lib/catalog";
import { imageUrl, pickWidth, srcSet } from "@/lib/images";
import { canPromotions, canReview } from "@/lib/permissions";
import { BANNER_SIZES, daysLeft, lastDay, promotionPhase, tashkentDay, type PromotionPhase } from "@/lib/promotions";
import { levelLabel } from "@/lib/map/doc";
import { HTML_LANG, type Locale } from "@/lib/routing";
import * as promos from "@/server/promotions";
import { codesForPromotion } from "@/server/promo-codes";
import { formatDiscount } from "@/lib/promo-codes";
import { deleteMallPromotionAction, deleteStorePromotionAction, hidePromotionAction, hideStorePromotionAction } from "@/server/promotion-actions";
import { NoStore, requireTenant } from "@/components/cabinet/pages";
import { PageHead, session } from "@/components/admin/pages";
import { ReviewDecision } from "@/components/admin/ReviewDecision";
import { ProductTile } from "@/components/site/ProductTile";
import { PromotionForm, type ProductOption, type PromotionFormValues } from "./PromotionForm";
import { BannerUpload, PromotionButtons } from "./PromotionTools";

type ReviewStatus = "draft" | "pending" | "published" | "hidden";

const formatUzs = (n: number) => new Intl.NumberFormat("ru-RU").format(n).replace(/ /g, " ");

/** "20 dek – 31 dek" in the visitor's language, Tashkent days. */
function dayRange(locale: Locale, startsAt: Date, endsAt: Date) {
  const f = new Intl.DateTimeFormat(HTML_LANG[locale], { day: "numeric", month: "short", timeZone: "Asia/Tashkent" });
  const noon = (day: string) => new Date(`${day}T12:00:00+05:00`);
  return `${f.format(noon(tashkentDay(startsAt)))} – ${f.format(noon(lastDay(endsAt)))}`;
}

const STATUS_TONE: Record<ReviewStatus, string> = {
  draft: "bg-ink/8 text-ink-2",
  pending: "bg-warning-soft text-warning",
  published: "bg-success-soft text-success",
  hidden: "bg-sun/20 text-ink",
};
const PHASE_TONE: Record<PromotionPhase, string> = {
  scheduled: "bg-lapis-soft text-lapis",
  active: "bg-saffron/20 text-ink",
  ended: "bg-ink/8 text-ink-3",
};

function Banner({ id, widths, alt, ratio = "aspect-[16/9]" }: { id: string | null; widths: number[]; alt: string; ratio?: string }) {
  return (
    <span className={`block overflow-hidden bg-subtle ${ratio}`}>
      {id && widths.length ? (
        // eslint-disable-next-line @next/next/no-img-element -- our own WebP sizes, see lib/images.ts
        <img src={imageUrl(id, pickWidth(widths, 960))} srcSet={srcSet(id, widths)} sizes={BANNER_SIZES} alt={alt} loading="lazy" decoding="async" className="size-full object-cover" />
      ) : (
        <span className="grid size-full place-items-center bg-gradient-to-br from-saffron/30 to-coral/20 text-4xl" aria-hidden="true">
          %
        </span>
      )}
    </span>
  );
}

/** One promotion in a staff list (cabinet or admin). */
async function StaffCard({ locale, p, href, store }: { locale: Locale; p: promos.PromotionRecord; href: string; store?: string }) {
  const t = await getTranslations("promotions");
  const c = await getTranslations("catalog");
  const now = new Date();
  const phase = promotionPhase(p, now);
  const title = pickText(p.title, locale);
  return (
    <li className="overflow-hidden rounded-[12px] border border-line bg-surface">
      <Link href={href} className="grid gap-0 hover:bg-subtle/50 sm:grid-cols-[200px_1fr]">
        <Banner id={p.bannerId} widths={p.bannerWidths} alt="" />
        <span className="grid content-start gap-1.5 p-4">
          {store && <span className="text-xs font-semibold tracking-wide text-ink-3 uppercase">{store}</span>}
          <span className="text-lg font-bold">{title || "—"}</span>
          <span className="text-sm text-ink-2 tabular-nums">{dayRange(locale, p.startsAt, p.endsAt)}</span>
          <span className="mt-1 flex flex-wrap gap-1.5">
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${STATUS_TONE[p.status]}`}>{c(`status.${p.status}`)}</span>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${PHASE_TONE[phase]}`}>
              {phase === "active" ? t("daysLeft", { n: daysLeft(p.endsAt, now) }) : t(`phase.${phase}`)}
            </span>
            <span className="rounded-full bg-ink/5 px-2.5 py-0.5 text-xs text-ink-2">{t("productsCount", { n: p.productIds.length })}</span>
          </span>
          {p.reviewNote && <span className="mt-1 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{t("sentBack", { note: p.reviewNote })}</span>}
        </span>
      </Link>
    </li>
  );
}

const formValues = (p: promos.PromotionRecord): PromotionFormValues => ({
  title: p.title,
  terms: p.terms,
  from: tashkentDay(p.startsAt),
  to: lastDay(p.endsAt),
  productIds: p.productIds,
});

const EMPTY: PromotionFormValues = { title: {}, terms: {}, from: "", to: "", productIds: [] };

// ---------------------------------------------------------------- cabinet

export async function CabinetPromotionsBody({ locale }: { locale: Locale }) {
  const tenant = await requireTenant(locale);
  const w = await getTranslations("work");
  const t = await getTranslations("promotions");
  const a = promos.promoActor(tenant);
  if (!a) return <NoStore text={w("noStore")} />;
  if (!a.canPromote) return <NoStore text={t("switchedOff")} />;
  const list = await promos.listStorePromotions(a);
  const now = new Date();
  const current = list.filter((p) => promotionPhase(p, now) !== "ended");
  const ended = list.filter((p) => promotionPhase(p, now) === "ended");
  return (
    <section className="mx-auto max-w-5xl px-4 py-6 lg:px-6">
      <PageHead
        title={t("title")}
        action={
          <Link href={`/${locale}/promotions/new`} className="btn btn-primary">
            + {t("new")}
          </Link>
        }
      />
      <p className="mt-1 max-w-2xl text-sm text-ink-2">{t("intro")}</p>
      {current.length === 0 ? (
        <p className="mt-6 rounded-[10px] border border-line bg-surface p-8 text-ink-2">{t("empty")}</p>
      ) : (
        <ul className="mt-6 grid gap-4">
          {current.map((p) => (
            <StaffCard key={p.id} locale={locale} p={p} href={`/${locale}/promotions/${p.id}`} />
          ))}
        </ul>
      )}
      {ended.length > 0 && (
        <>
          <h2 className="mt-10 text-lg font-bold">{t("archive")}</h2>
          <ul className="mt-3 grid gap-4 opacity-80">
            {ended.map((p) => (
              <StaffCard key={p.id} locale={locale} p={p} href={`/${locale}/promotions/${p.id}`} />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

export async function CabinetPromotionEditBody({ locale, id, created }: { locale: Locale; id: string; created: boolean }) {
  const tenant = await requireTenant(locale);
  const w = await getTranslations("work");
  const t = await getTranslations("promotions");
  const a = promos.promoActor(tenant);
  if (!a) return <NoStore text={w("noStore")} />;
  if (!a.canPromote) return <NoStore text={t("switchedOff")} />;
  const isNew = id === "new";
  const p = isNew ? null : await promos.getStorePromotion(a, id);
  if (!isNew && !p) notFound();
  const options = await promos.listPromoProductOptions(a);
  const c = await getTranslations("catalog");
  const products: ProductOption[] = options.map((o) => ({
    id: o.id,
    label: pickText(o.name, locale),
    hint: `${formatUzs(o.salePriceUzs ?? o.priceUzs)} so'm${o.salePriceUzs ? ` (${formatUzs(o.priceUzs)})` : ""} · ${c(`status.${o.status}`)}`,
  }));
  return (
    <section className="mx-auto max-w-5xl px-4 py-6 lg:px-6">
      <Link href={`/${locale}/promotions`} className="text-sm font-semibold text-ink-3 hover:text-ink">
        ← {t("title")}
      </Link>
      <PageHead title={isNew ? t("new") : pickText(p!.title, locale)} />
      {created && <p className="mt-3 rounded-[10px] bg-success-soft px-4 py-2.5 text-sm text-success">{t("createdHint")}</p>}
      {p?.reviewNote && <p className="mt-3 rounded-[10px] bg-danger-soft px-4 py-2.5 text-sm text-danger">{t("sentBack", { note: p.reviewNote })}</p>}
      <div className={`mt-6 grid gap-8 ${p ? "lg:grid-cols-[1fr_320px]" : ""}`}>
        <PromotionForm
          area="cabinet"
          locale={locale}
          id={p?.id}
          initial={p ? formValues(p) : EMPTY}
          products={products}
          underReview={a.requiresReview}
          today={tashkentDay(new Date())}
        />
        {p && (
          <aside className="grid content-start gap-5">
            <div>
              <h2 className="mb-2 font-bold">{t("banner")}</h2>
              <BannerUpload uploadUrl={`/api/cabinet/promotions/${p.id}/banner`} banner={p.bannerId ? { id: p.bannerId, widths: p.bannerWidths } : null} canEdit title={pickText(p.title, locale)} />
            </div>
            <PromotionButtons id={p.id} locale={locale} hide={hideStorePromotionAction} remove={deleteStorePromotionAction} canHide={p.status !== "hidden"} />
          </aside>
        )}
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ admin

const ADMIN_TABS = ["live", "pending", "mall", "ended", "all"] as const;
type AdminTab = (typeof ADMIN_TABS)[number];

export async function AdminPromotionsBody({ locale, tab: rawTab }: { locale: Locale; tab?: string }) {
  const { actor, access } = await session(locale);
  const t = await getTranslations("promotions");
  const c = await getTranslations("catalog");
  const list = await promos.listPromotions(actor);
  if (!list) return <p className="mx-auto max-w-6xl px-6 py-10">{c("errors.forbidden")}</p>;
  const tab: AdminTab = (ADMIN_TABS as readonly string[]).includes(rawTab ?? "") ? (rawTab as AdminTab) : "live";
  const now = new Date();
  const match = (p: promos.AdminPromotion, f: AdminTab) =>
    f === "all"
      ? true
      : f === "pending"
        ? p.status === "pending"
        : f === "mall"
          ? p.store === null && p.storeId === null
          : f === "ended"
            ? promotionPhase(p, now) === "ended"
            : p.status === "published" && promotionPhase(p, now) !== "ended";
  const counts = Object.fromEntries(ADMIN_TABS.map((f) => [f, list.filter((p) => match(p, f)).length])) as Record<AdminTab, number>;
  const shown = list.filter((p) => match(p, tab));
  return (
    <section className="mx-auto max-w-6xl px-6 py-10">
      <PageHead
        title={t("adminTitle")}
        action={
          canPromotions(access, "edit") ? (
            <Link href={`/${locale}/promotions/new`} className="btn btn-primary">
              + {t("newCampaign")}
            </Link>
          ) : undefined
        }
      />
      <p className="mt-2 max-w-3xl text-sm text-ink-2">{t("adminIntro")}</p>
      <nav aria-label={t("adminTitle")} className="mt-5 flex gap-1 overflow-x-auto border-b border-line">
        {ADMIN_TABS.map((f) => (
          <Link
            key={f}
            href={`/${locale}/promotions${f === "live" ? "" : `?tab=${f}`}`}
            aria-current={f === tab ? "page" : undefined}
            className="-mb-px flex shrink-0 items-center gap-1.5 border-b-2 border-transparent px-3 py-2.5 text-sm font-semibold whitespace-nowrap text-ink-2 hover:text-ink aria-[current=page]:border-saffron aria-[current=page]:text-ink"
          >
            {t(`tab.${f}`)}
            <span className="rounded-full bg-subtle px-1.5 text-xs text-ink-3 tabular-nums">{counts[f]}</span>
          </Link>
        ))}
      </nav>
      {shown.length === 0 ? (
        <p className="mt-6 rounded-[10px] border border-line bg-surface p-8 text-ink-2">{t("emptyTab")}</p>
      ) : (
        <ul className="mt-6 grid gap-4">
          {shown.map((p) => (
            <StaffCard
              key={p.id}
              locale={locale}
              p={p}
              href={`/${locale}/promotions/${p.id}`}
              store={p.store ? `${pickText(p.store.name, locale)}${p.store.unit ? ` · ${p.store.unit}` : ""}` : t("mallCampaign")}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

export async function AdminPromotionEditBody({ locale, id, created }: { locale: Locale; id: string; created: boolean }) {
  const { actor, access } = await session(locale);
  const t = await getTranslations("promotions");
  const c = await getTranslations("catalog");
  const isNew = id === "new";
  if (isNew && !canPromotions(access, "edit")) notFound();
  const p = isNew ? null : await promos.getPromotion(actor, id);
  if (!isNew && !p) notFound();

  // A store's promotion is the store's text: the mall reads it, reviews it or hides it.
  if (p && p.storeId) {
    const canHide = (canReview(access) || canPromotions(access, "edit")) && p.status !== "hidden";
    return (
      <section className="mx-auto max-w-5xl px-6 py-10">
        <Link href={`/${locale}/promotions`} className="text-sm font-semibold text-ink-3 hover:text-ink">
          ← {t("adminTitle")}
        </Link>
        <PageHead title={pickText(p.title, locale)} />
        <p className="mt-1 text-sm text-ink-2">
          {p.store ? pickText(p.store.name, locale) : "—"} · {dayRange(locale, p.startsAt, p.endsAt)} · {c(`status.${p.status}`)}
        </p>
        <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_320px]">
          <div className="grid content-start gap-4">
            <span className="overflow-hidden rounded-[12px] border border-line">
              <Banner id={p.bannerId} widths={p.bannerWidths} alt={pickText(p.title, locale)} />
            </span>
            <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
              {(["uz", "cy", "ru"] as const).map((l) => (
                <div key={l} className="contents">
                  <dt className="font-semibold text-ink-3">{l.toUpperCase()}</dt>
                  <dd>
                    <b>{p.title[l] || "—"}</b>
                    {p.terms[l] && <span className="mt-0.5 block whitespace-pre-line text-ink-2">{p.terms[l]}</span>}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="text-sm text-ink-2">{t("productsCount", { n: p.productIds.length })}</p>
          </div>
          <aside className="grid content-start gap-3">
            {p.reviewNote && <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{t("sentBack", { note: p.reviewNote })}</p>}
            <p className="text-xs text-ink-3">{t("storeOwned")}</p>
            <PromotionButtons id={p.id} locale={locale} hide={hidePromotionAction} canHide={canHide} />
          </aside>
        </div>
      </section>
    );
  }

  const options = await promos.listCampaignProductOptions(actor);
  const products: ProductOption[] = options.map((o) => ({ id: o.id, label: pickText(o.name, locale), hint: `${formatUzs(o.salePriceUzs ?? o.priceUzs)} so'm` }));
  const canEdit = canPromotions(access, "edit");
  return (
    <section className="mx-auto max-w-5xl px-6 py-10">
      <Link href={`/${locale}/promotions`} className="text-sm font-semibold text-ink-3 hover:text-ink">
        ← {t("adminTitle")}
      </Link>
      <PageHead title={isNew ? t("newCampaign") : pickText(p!.title, locale)} />
      {created && <p className="mt-3 rounded-[10px] bg-success-soft px-4 py-2.5 text-sm text-success">{t("createdHint")}</p>}
      <div className={`mt-6 grid gap-8 ${p ? "lg:grid-cols-[1fr_320px]" : ""}`}>
        <PromotionForm area="admin" locale={locale} id={p?.id} initial={p ? formValues(p) : EMPTY} products={products} canEdit={canEdit} today={tashkentDay(new Date())} />
        {p && (
          <aside className="grid content-start gap-5">
            <div>
              <h2 className="mb-2 font-bold">{t("banner")}</h2>
              <BannerUpload uploadUrl={`/api/admin/promotions/${p.id}/banner`} banner={p.bannerId ? { id: p.bannerId, widths: p.bannerWidths } : null} canEdit={canEdit} title={pickText(p.title, locale)} />
            </div>
            <PromotionButtons
              id={p.id}
              locale={locale}
              hide={canEdit ? hidePromotionAction : undefined}
              remove={canPromotions(access, "delete") ? deleteMallPromotionAction : undefined}
              canHide={p.status !== "hidden"}
            />
          </aside>
        )}
      </div>
    </section>
  );
}

/** Store promotions waiting for review, for the moderation page. */
export async function PromotionQueueSection({ locale }: { locale: Locale }) {
  const { actor } = await session(locale);
  const t = await getTranslations("review");
  const queue = await promos.listPromotionQueue(actor);
  if (!queue) return null;
  return (
    <>
      <div className="mt-12 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-xl font-bold">{t("promotions.title")}</h2>
        <span className="text-sm text-ink-2">{t("promotions.count", { count: queue.length })}</span>
      </div>
      <p className="mt-2 max-w-3xl text-sm text-ink-2">{t("promotions.intro")}</p>
      {queue.length === 0 ? (
        <p className="mt-5 rounded-[10px] border border-line bg-surface p-6 text-ink-2">✓ {t("promotions.empty")}</p>
      ) : (
        <ul className="mt-5 grid gap-5 md:grid-cols-2">
          {queue.map((p) => (
            <li key={p.id} className="grid content-start gap-3 overflow-hidden rounded-[12px] border border-line bg-surface shadow-sm">
              <Banner id={p.bannerId} widths={p.bannerWidths} alt="" />
              <div className="grid gap-2 px-5 pb-5">
                <p className="text-xs font-semibold tracking-wide text-ink-3 uppercase">{p.store ? pickText(p.store.name, locale) : "—"}</p>
                <h3 className="text-lg font-bold">{pickText(p.title, locale)}</h3>
                <p className="text-sm text-ink-2 tabular-nums">{dayRange(locale, p.startsAt, p.endsAt)}</p>
                {(["uz", "cy", "ru"] as const).map((l) =>
                  p.terms[l] ? (
                    <p key={l} className="text-sm whitespace-pre-line text-ink-2">
                      <b className="text-ink-3">{l.toUpperCase()}</b> {p.terms[l]}
                    </p>
                  ) : null,
                )}
                <Link href={`/${locale}/promotions/${p.id}`} className="text-sm font-semibold text-lapis hover:underline">
                  {t("promotions.open")}
                </Link>
                <ReviewDecision id={p.id} seen={p.updatedAt.toISOString()} kind="promotion" />
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

// ------------------------------------------------------------------- site

async function PublicCard({ locale, p }: { locale: Locale; p: promos.LivePromotion }) {
  const t = await getTranslations("promotions");
  const title = pickText(p.title, locale);
  const left = daysLeft(p.endsAt, new Date());
  return (
    <li className="glass overflow-hidden rounded-[24px]">
      <Link href={`/${locale}/promotions/${p.id}`} className="block">
        <Banner id={p.bannerId} widths={p.bannerWidths} alt={title} />
        <span className="grid gap-1 p-5">
          <span className="text-xs font-bold tracking-wide text-ink-3 uppercase">{p.store ? `${pickText(p.store.name, locale)}${p.store.floor !== null ? ` · ${t("floor", { n: levelLabel(p.store.floor) })}` : ""}` : t("mallCampaign")}</span>
          <span className="text-lg leading-snug font-extrabold">{title}</span>
          <span className="text-sm text-ink-2">
            {dayRange(locale, p.startsAt, p.endsAt)} · <b className="text-ink">{t("daysLeft", { n: left })}</b>
          </span>
        </span>
      </Link>
    </li>
  );
}

/** Every promotion running now (mall campaigns first). */
export async function SitePromotionsBody({ locale }: { locale: Locale }) {
  const t = await getTranslations("promotions");
  const list = await promos.listLivePromotions();
  return (
    <div className="relative z-10 mx-auto max-w-[1360px] px-6 pt-10 pb-16 sm:px-10 lg:px-20">
      <h1 className="text-[34px] leading-tight font-extrabold tracking-[-0.03em] sm:text-[44px]">{t("siteTitle")}</h1>
      <p className="mt-2 max-w-2xl text-ink-2">{t("siteIntro")}</p>
      {list.length === 0 ? (
        <p className="glass mt-8 rounded-[22px] p-6 text-ink-2">{t("siteEmpty")}</p>
      ) : (
        <ul className="mt-8 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((p) => (
            <PublicCard key={p.id} locale={locale} p={p} />
          ))}
        </ul>
      )}
    </div>
  );
}

/** Live promotions of one store, on its public page (nothing when there are none). */
export async function StorePromotionsStrip({ locale, storeId }: { locale: Locale; storeId: string }) {
  const list = await promos.listLivePromotions({ storeId, limit: 6 });
  if (!list.length) return null;
  const t = await getTranslations("promotions");
  return (
    <section className="mt-10">
      <h2 className="text-2xl font-extrabold tracking-[-0.02em]">{t("storeStrip")}</h2>
      <ul className="mt-4 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {list.map((p) => (
          <PublicCard key={p.id} locale={locale} p={p} />
        ))}
      </ul>
    </section>
  );
}

export async function SitePromotionBody({ locale, id }: { locale: Locale; id: string }) {
  const t = await getTranslations("promotions");
  const p = await promos.getLivePromotion(id);
  if (!p) {
    return (
      <div className="relative z-10 mx-auto max-w-[900px] px-6 pt-10 pb-16">
        <meta name="robots" content="noindex" />
        <Link href={`/${locale}/promotions`} className="text-sm font-semibold text-ink-3 hover:text-ink">
          ← {t("siteTitle")}
        </Link>
        <p className="glass mt-6 rounded-[22px] p-6 text-ink-2">{t("siteGone")}</p>
      </div>
    );
  }
  const title = pickText(p.title, locale);
  const terms = pickText(p.terms, locale);
  const codeList = await codesForPromotion(p.id);
  return (
    <div className="relative z-10 mx-auto max-w-[1360px] px-6 pt-10 pb-16 sm:px-10 lg:px-20">
      <TrackEvent kind="promo_view" />
      <Link href={`/${locale}/promotions`} className="text-sm font-semibold text-ink-3 hover:text-ink">
        ← {t("siteTitle")}
      </Link>
      <section className="glass mt-4 grid overflow-hidden rounded-[30px] lg:grid-cols-[1.4fr_1fr]">
        <Banner id={p.bannerId} widths={p.bannerWidths} alt={title} />
        <div className="grid content-center gap-3 p-6 sm:p-8">
          <p className="text-xs font-bold tracking-wide text-ink-3 uppercase">
            {p.store ? (
              <Link href={`/${locale}/stores/${p.store.slug}`} className="hover:text-ink">
                {pickText(p.store.name, locale)}
                {p.store.unit ? ` · ${p.store.unit}` : ""}
                {p.store.floor !== null && ` · ${t("floor", { n: levelLabel(p.store.floor) })}`}
              </Link>
            ) : (
              t("mallCampaign")
            )}
          </p>
          <h1 className="text-[30px] leading-tight font-extrabold tracking-[-0.03em] sm:text-[40px]">{title}</h1>
          <p className="text-ink-2">
            {dayRange(locale, p.startsAt, p.endsAt)} · <b className="text-ink">{t("daysLeft", { n: daysLeft(p.endsAt, new Date()) })}</b>
          </p>
          {terms && <p className="leading-relaxed whitespace-pre-line text-ink-2">{terms}</p>}
          {p.store && p.store.floor !== null && (
            <p>
              <Link href={`/${locale}/map?store=${p.store.slug}`} className="btn btn-primary inline-flex" data-track="contact_route" data-store={p.store.slug} data-promo-route>
                {t("route")}
              </Link>
            </p>
          )}
          {codeList.map((c) => (
            <p key={c.code} className="flex flex-wrap items-center gap-2 text-sm">
              {t("codeLabel")}
              <span className="rounded-lg border border-dashed border-saffron bg-saffron/10 px-3 py-1.5 font-mono text-base font-extrabold tracking-wider">{c.code}</span>
              <b>−{formatDiscount(c.kind, c.value)}</b>
            </p>
          ))}
        </div>
      </section>
      {p.products.length > 0 && (
        <>
          <h2 className="mt-10 text-2xl font-extrabold tracking-[-0.02em]">{t("siteProducts")}</h2>
          <ul className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
            {p.products.map((x) => (
              <ProductTile
                key={x.id}
                name={pickText(x.name, locale)}
                description={p.store ? "" : pickText(x.store.name, locale)}
                priceUzs={x.priceUzs}
                salePriceUzs={x.salePriceUzs}
                inStock={x.inStock}
                photos={x.images.map((i) => ({ id: i.id, widths: i.widths, width: i.width, height: i.height }))}
              />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

export async function promotionMeta(locale: Locale, id: string): Promise<{ title: string; description?: string } | null> {
  const p = await promos.getLivePromotion(id);
  if (!p) return null;
  return { title: pickText(p.title, locale), description: pickText(p.terms as LocalizedText, locale) || undefined };
}
