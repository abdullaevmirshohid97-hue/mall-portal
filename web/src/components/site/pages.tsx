// Public site pages (Stage 2D): store directory and store page. Route files
// under app/[locale]/site only unwrap params; bodies read request data (query,
// slug), so they render inside Suspense. Data comes from server/public.ts (RLS:
// published only).
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { pickText } from "@/lib/catalog";
import { cleanSlug, filterStores, type DirectoryCategory, type DirectoryStore } from "@/lib/directory";
import type { Locale } from "@/lib/routing";
import { matchesWords, MAX_QUERY, queryWords, searchKeyOf } from "@/lib/search";
import * as publicData from "@/server/public";
import { storeOnMap } from "@/server/public-map";
import { ProductTile } from "./ProductTile";
import { storeOrderInfo } from "@/server/orders";
import { botUsername } from "@/lib/telegram";
import { TelegramLink } from "./TelegramLink";
import { StorePromotionsStrip } from "@/components/promotions/pages";
import { StoreReviewsSection } from "@/components/returns/pages";
import { TrackEvent } from "./Tracker";
import { jsonLd, storeJsonLd } from "@/lib/seo";
import { publicOrigin } from "@/server/seo";

function Initials({ name }: { name: string }) {
  const letters = name
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return (
    <span className="bg-grad grid size-full place-items-center text-lg font-black tracking-wide" aria-hidden="true">
      {letters}
    </span>
  );
}

function Logo({ url, name, size }: { url: string | null; name: string; size: number }) {
  return (
    <span className="block shrink-0 overflow-hidden rounded-[14px] bg-surface" style={{ width: size, height: size }}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- our own /media WebP logo
        <img src={url} alt="" className="size-full object-cover" loading="lazy" decoding="async" />
      ) : (
        <Initials name={name} />
      )}
    </span>
  );
}

function SearchBox({ action, q, placeholder, button, hidden }: { action: string; q: string; placeholder: string; button: string; hidden?: Record<string, string> }) {
  return (
    <form action={action} method="get" role="search" className="glass flex max-w-[620px] items-center gap-3 rounded-[16px] border-2 border-violet py-1.5 pr-1.5 pl-5">
      <label htmlFor="q" className="sr-only">
        {placeholder}
      </label>
      {Object.entries(hidden ?? {}).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <input
        id="q"
        name="q"
        type="search"
        defaultValue={q}
        maxLength={MAX_QUERY}
        placeholder={placeholder}
        className="min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-3"
      />
      <button type="submit" className="btn btn-primary">
        {button}
      </button>
    </form>
  );
}

// --------------------------------------------------------------- directory

export async function DirectoryBody({ locale, q, category }: { locale: Locale; q: string; category?: string }) {
  const t = await getTranslations("site.directory");
  const { stores, categories } = await publicData.listDirectory();
  const catSlug = cleanSlug(category);
  const active = categories.find((c) => c.slug === catSlug) ?? null;
  const found = filterStores(stores, categories, { q, categoryId: active?.id ?? null, locale });
  const base = `/${locale}/stores`;
  const href = (slug?: string) => {
    const sp = new URLSearchParams();
    if (q) sp.set("q", q);
    if (slug) sp.set("c", slug);
    const s = sp.toString();
    return s ? `${base}?${s}` : base;
  };

  return (
    <div className="relative z-10 mx-auto max-w-[1360px] px-6 pt-12 pb-16 sm:px-10 lg:px-20">
      <h1 className="text-[40px] leading-[1.05] font-extrabold tracking-[-0.03em] sm:text-5xl">{t("title")}</h1>
      <p className="mt-3 max-w-[620px] text-ink-2">{t("lead")}</p>
      <div className="mt-6">
        <SearchBox action={base} q={q} placeholder={t("search")} button={t("searchButton")} hidden={active ? { c: active.slug } : undefined} />
      </div>

      {categories.length > 0 && (
        <nav aria-label={t("title")} className="mt-5 flex flex-wrap gap-2">
          {[{ slug: undefined, label: t("all") }, ...categories.map((c) => ({ slug: c.slug, label: pickText(c.name, locale) }))].map((c) => {
            const on = (c.slug ?? null) === (active?.slug ?? null);
            return (
              <Link
                key={c.slug ?? "all"}
                href={href(c.slug)}
                aria-current={on ? "page" : undefined}
                // Active: solid violet pill; the others are white cards (.glass).
                className={`rounded-full px-4 py-2 text-sm font-semibold ${on ? "bg-primary text-on-primary" : "glass text-ink-2 hover:text-ink"}`}
              >
                {c.label}
              </Link>
            );
          })}
        </nav>
      )}

      {q.trim() && <TrackEvent kind={found.length ? "search" : "search_empty"} term={q} />}
      <p className="mt-8 text-sm font-semibold text-ink-3" role="status">
        {t("count", { n: found.length })}
      </p>
      {found.length === 0 ? (
        <div className="glass mt-3 max-w-[620px] rounded-[22px] p-6">
          <p className="text-ink-2">{t("empty")}</p>
          {(q || active) && (
            <Link href={base} className="mt-3 inline-block text-sm font-bold underline">
              {t("reset")}
            </Link>
          )}
        </div>
      ) : (
        <ul className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {found.map((s) => (
            <StoreCard key={s.slug} store={s} locale={locale} categories={categories} unitLabel={(unit) => t("unit", { unit })} />
          ))}
        </ul>
      )}
    </div>
  );
}

function StoreCard({
  store,
  locale,
  categories,
  unitLabel,
}: {
  store: DirectoryStore;
  locale: Locale;
  categories: DirectoryCategory[];
  unitLabel: (unit: string) => string;
}) {
  const name = pickText(store.name, locale);
  const cats = categories.filter((c) => store.categoryIds.includes(c.id)).map((c) => pickText(c.name, locale));
  return (
    <li>
      <Link href={`/${locale}/stores/${store.slug}`} className="glass flex h-full items-center gap-4 rounded-[22px] p-4 transition hover:-translate-y-0.5">
        <Logo url={store.logoUrl} name={name} size={64} />
        <span className="min-w-0">
          <b className="block truncate text-lg">{name}</b>
          {store.unit && <span className="block text-sm text-ink-2">{unitLabel(store.unit)}</span>}
          {cats.length > 0 && <span className="block truncate text-xs text-ink-3">{cats.join(" · ")}</span>}
        </span>
      </Link>
    </li>
  );
}

// -------------------------------------------------------------- store page

function StoreNotFound({ locale, text, back }: { locale: Locale; text: string; back: string }) {
  return (
    <div className="relative z-10 mx-auto max-w-[1360px] px-6 pt-16 pb-16 sm:px-10 lg:px-20">
      <meta name="robots" content="noindex" />
      <div className="glass max-w-[620px] rounded-[22px] p-8">
        <p className="text-5xl font-extrabold tracking-tight text-ink-3">404</p>
        <p className="mt-3 text-lg">{text}</p>
        <Link href={`/${locale}/stores`} className="btn btn-primary mt-6">
          {back}
        </Link>
      </div>
    </div>
  );
}

export async function StoreBody({ locale, slug, q }: { locale: Locale; slug: string; q: string }) {
  const t = await getTranslations("site.directory");
  const store = await publicData.getPublicStore(slug);
  // The shell is already streamed, so the status stays 200 either way (Next docs,
  // loading.md "Status codes"). A translated message + noindex instead of the
  // default English 404; React hoists the <meta> into <head>.
  if (!store) return <StoreNotFound locale={locale} text={t("notFound")} back={t("back")} />;

  const name = pickText(store.name, locale);
  const description = pickText(store.description, locale);
  const words = queryWords(q);
  const products = words.length ? store.products.filter((p) => matchesWords(searchKeyOf(p.name), words)) : store.products;
  const tel = store.telegram?.replace(/^@/, "");
  // F4: the button shows only when the store is on the published map (#72).
  const onMap = await storeOnMap(store.id);
  // Stage 10: live variants and whether the store takes orders at all.
  const orderInfo = await storeOrderInfo(store.id);
  const m = await getTranslations("site.mapPage");
  const bot = botUsername(process.env.TELEGRAM_BOT_USERNAME);

  return (
    <div className="relative z-10 mx-auto max-w-[1360px] px-6 pt-10 pb-16 sm:px-10 lg:px-20">
      <TrackEvent kind="store_view" store={store.slug} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLd(storeJsonLd(publicOrigin(), locale, { slug: store.slug, name, description, phone: store.phone, hours: store.hours, logoUrl: store.logoUrl })),
        }}
      />
      <Link href={`/${locale}/stores`} className="text-sm font-semibold text-ink-3 hover:text-ink">
        {t("back")}
      </Link>

      <section className="glass mt-4 grid gap-6 rounded-[30px] p-6 sm:p-8 lg:grid-cols-[1fr_320px]">
        <div className="flex items-start gap-5">
          <Logo url={store.logoUrl} name={name} size={88} />
          <div className="min-w-0">
            <h1 className="text-[34px] leading-tight font-extrabold tracking-[-0.03em] sm:text-[44px]">{name}</h1>
            <p className="mt-1 flex flex-wrap gap-x-3 text-ink-2">
              {store.unit && <span>{t("unit", { unit: store.unit })}</span>}
              {store.categories.map((c) => (
                <Link key={c.id} href={`/${locale}/stores?c=${c.slug}`} className="text-ink-3 hover:text-ink">
                  {pickText(c.name, locale)}
                </Link>
              ))}
            </p>
            {description && <p className="mt-4 max-w-[640px] leading-relaxed text-ink-2">{description}</p>}
            <div className="mt-5 flex flex-wrap gap-2">
            {onMap && (
              <Link href={`/${locale}/map?store=${store.slug}`} className="btn btn-primary inline-flex gap-2" data-track="contact_route" data-store={store.slug}>
                <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                  <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21Z" />
                  <circle cx={12} cy={9.5} r={2.5} />
                </svg>
                {m("showOnMap")}
              </Link>
            )}
            {bot && <TelegramLink bot={bot} storeSlug={store.slug} label={m("openInTelegram")} track />}
            </div>
          </div>
        </div>
        <dl className="grid content-start gap-3 text-sm">
          {store.hours && (
            <div>
              <dt className="text-ink-3">{t("hours")}</dt>
              <dd className="text-lg font-bold tabular-nums">
                {store.hours.open} – {store.hours.close}
              </dd>
            </div>
          )}
          {store.phone && (
            <div>
              <dt className="text-ink-3">{t("phone")}</dt>
              <dd>
                <a href={`tel:${store.phone}`} className="font-bold tabular-nums hover:underline" data-track="contact_phone" data-store={store.slug}>
                  {store.phone}
                </a>
              </dd>
            </div>
          )}
          {tel && (
            <div>
              <dt className="text-ink-3">{t("telegram")}</dt>
              <dd>
                <a
                  href={`https://t.me/${encodeURIComponent(tel)}`}
                  rel="noopener noreferrer"
                  target="_blank"
                  className="font-bold hover:underline"
                  data-track="contact_telegram"
                  data-store={store.slug}
                >
                  @{tel}
                </a>
              </dd>
            </div>
          )}
        </dl>
      </section>

      <StorePromotionsStrip locale={locale} storeId={store.id} />

      <div className="mt-10 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-extrabold tracking-[-0.02em]">{t("products")}</h2>
          <p className="text-sm text-ink-3">{t("productsCount", { n: store.products.length })}</p>
        </div>
        {store.products.length > 0 && (
          <div className="w-full sm:w-[420px]">
            <SearchBox action={`/${locale}/stores/${store.slug}`} q={q} placeholder={t("productSearch")} button={t("searchButton")} />
          </div>
        )}
      </div>

      {store.products.length === 0 ? (
        <p className="glass mt-4 rounded-[22px] p-6 text-ink-2">{t("noProducts")}</p>
      ) : products.length === 0 ? (
        <p className="glass mt-4 rounded-[22px] p-6 text-ink-2" role="status">
          {t("noMatch", { q })}
        </p>
      ) : (
        <ul className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
          {products.map((p) => (
            <ProductTile
              key={p.id}
              name={pickText(p.name, locale)}
              description={pickText(p.description, locale)}
              priceUzs={p.priceUzs}
              salePriceUzs={p.salePriceUzs}
              inStock={p.inStock}
              photos={p.photos}
              order={orderInfo.canOrder ? { store: store.slug, variants: orderInfo.variants.get(p.id) ?? [] } : undefined}
            />
          ))}
        </ul>
      )}

      {/* Stage 12: rating, reviews and the return rule (F24, F25). */}
      <StoreReviewsSection locale={locale} storeId={store.id} />
    </div>
  );
}

/** Title and description for the store page (shared with generateMetadata). */
export async function storeMeta(locale: Locale, slug: string) {
  const store = await publicData.getPublicStore(slug);
  if (!store) return null;
  return { title: pickText(store.name, locale), description: pickText(store.description, locale) || undefined, slug: store.slug, logoUrl: store.logoUrl };
}
