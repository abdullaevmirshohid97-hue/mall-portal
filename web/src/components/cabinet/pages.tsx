// Store cabinet pages (kabinet.[domain]) in design v3. Route files under
// app/[locale]/cabinet only unwrap params. Every body reads the session and the
// store membership, so it renders per request inside Suspense.
import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { pickText } from "@/lib/catalog";
import { MAX_STORE_PHOTOS, qualityOf } from "@/lib/images";
import type { Locale } from "@/lib/routing";
import { confirmContentAction } from "@/server/product-actions";
import { STALE_DAYS, myContentAge } from "@/server/freshness";
import * as products from "@/server/products";
import { listStorePhotos, photoActor } from "@/server/store-photos";
import { getTenant, tenantActor, type TenantContext } from "@/server/tenant";
import { requireStaff } from "@/components/staff/require-staff";
import { ContextCard, WorkNav, WorkShell, type NavKey } from "@/components/work/WorkShell";
import { visibleSections, type GatedSection } from "@/lib/store-perms";
import { ProductDrawer } from "./ProductDrawer";
import { ProductGrid, type GridItem } from "./ProductGrid";
import { StorePhotos } from "./StorePhotos";

/** Session + store, or a redirect to the login page. */
export async function requireTenant(locale: Locale): Promise<TenantContext> {
  await requireStaff("cabinet", locale);
  const t = await getTenant();
  if (!t) redirect(`/${locale}/login`);
  return t;
}

async function CabinetContext({ locale }: { locale: Locale }) {
  const t = await requireTenant(locale);
  const w = await getTranslations("work");
  if (!t.store) return <ContextCard label={w("store")} value="—" />;
  const name = pickText(t.store.name, locale);
  return <ContextCard label={w("store")} value={t.store.unit ? `${name} · ${t.store.unit}` : name} />;
}

/** The three everyday tasks are always one click away (concept v3, "3 clicks"). */
async function QuickActions({ locale }: { locale: Locale }) {
  const w = await getTranslations("work");
  return (
    <>
      <span className="btn btn-sm cursor-default opacity-60 max-sm:hidden" aria-disabled="true" title={w("soon")}>
        {w("quick.sale")}
      </span>
      <Link href={`/${locale}/promotions/new`} className="btn btn-sm max-sm:hidden">
        {w("quick.promotion")}
      </Link>
      <Link href={`/${locale}/products?new=1`} className="btn btn-primary btn-sm">
        + {w("quick.product")}
      </Link>
    </>
  );
}

/** Menu sections a store permission can switch off (F29). */
const GATED: readonly GatedSection[] = ["sales", "journal", "customers", "stock", "promotions", "promoCodes", "orders", "returns", "payments"];

/** The cabinet menu without the sections this store may not use. */
async function CabinetNav({ locale, active }: { locale: Locale; active: NavKey }) {
  const t = await requireTenant(locale);
  const allowed = t.store ? visibleSections(t.perms) : new Set<GatedSection>();
  return <WorkNav area="cabinet" locale={locale} active={active} hide={GATED.filter((s) => !allowed.has(s))} />;
}

export async function CabinetFrame({ locale, active, children }: { locale: Locale; active: NavKey; children: ReactNode }) {
  const a = await getTranslations("auth");
  return (
    <WorkShell
      area="cabinet"
      locale={locale}
      active={active}
      context={<CabinetContext locale={locale} />}
      quick={<QuickActions locale={locale} />}
      nav={<CabinetNav locale={locale} active={active} />}
      hideWhileLoading={GATED}
    >
      <Suspense fallback={<p className="mx-auto max-w-6xl px-6 py-16 text-ink-3">{a("loading")}</p>}>{children}</Suspense>
    </WorkShell>
  );
}

export function NoStore({ text }: { text: string }) {
  return (
    <section className="mx-auto max-w-3xl px-6 py-12">
      <p className="rounded-[10px] border border-line bg-surface p-6 text-ink-2">{text}</p>
    </section>
  );
}

// -------------------------------------------------------------------- home

export async function CabinetHomeBody({ locale }: { locale: Locale }) {
  const tenant = await requireTenant(locale);
  const w = await getTranslations("work");
  const t = await getTranslations("products");
  const actor = tenantActor(tenant);
  if (!actor) return <NoStore text={w("noStore")} />;
  const list = await products.listProducts(actor);
  const age = await myContentAge(actor);
  const published = list.filter((p) => p.status === "published").length;
  const low = list.filter((p) => p.images[0] && qualityOf(p.images[0].width, p.images[0].height) === "low").length;
  const stats = [
    { label: t("home.products"), value: list.length },
    { label: t("home.published"), value: published },
    { label: t("home.drafts"), value: list.filter((p) => p.status === "draft").length },
    { label: t("home.lowQuality"), value: low, warn: low > 0 },
  ];

  return (
    <section className="mx-auto max-w-6xl px-6 py-8">
      <h1 className="text-2xl font-bold tracking-tight">{t("home.hello", { name: tenant.session.name })}</h1>
      {age >= STALE_DAYS && (
        <form action={confirmContentAction} className="mt-4 flex flex-wrap items-center gap-3 rounded-[10px] border border-warning/40 bg-warning-soft p-4 text-sm" data-stale={age}>
          <p className="flex-1">
            <b className="block">{t("home.stale", { n: age })}</b>
            {t("home.staleHint")}
          </p>
          <button className="rounded-full bg-primary px-4 py-2 font-bold text-on-primary">{t("home.staleConfirm")}</button>
        </form>
      )}
      <dl className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-[10px] border border-line bg-surface p-4">
            <dt className="text-sm text-ink-3">{s.label}</dt>
            <dd className={`mt-1 text-2xl font-bold tabular-nums ${s.warn ? "text-warning" : ""}`}>{s.value}</dd>
          </div>
        ))}
      </dl>
      <h2 className="mt-8 text-lg font-bold">{t("home.tasks")}</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Link href={`/${locale}/products?new=1`} className="rounded-[10px] border border-line bg-surface p-4 font-semibold hover:border-lapis hover:text-lapis">
          + {t("home.addProduct")}
        </Link>
        <Link href={`/${locale}/products`} className="rounded-[10px] border border-line bg-surface p-4 font-semibold hover:border-lapis hover:text-lapis">
          ⠿ {t("home.sortProducts")}
        </Link>
      </div>
      <p className="mt-6 text-sm text-ink-3">{t("home.soonSales")}</p>
    </section>
  );
}

// ------------------------------------------------------------ store photos

/** Interior photos of the store (F51): upload, order, review state. */
export async function StorePhotosBody({ locale }: { locale: Locale }) {
  const tenant = await requireTenant(locale);
  const w = await getTranslations("work");
  const actor = photoActor(tenant);
  if (!actor) return <NoStore text={w("noStore")} />;
  const photos = await listStorePhotos(actor);
  return (
    <StorePhotos
      photos={photos.map((ph) => ({ id: ph.id, status: ph.status, reviewNote: ph.reviewNote, widths: ph.widths, width: ph.width, height: ph.height }))}
      max={MAX_STORE_PHOTOS}
      canEdit={actor.canEditInfo}
      underReview={actor.requiresReview}
    />
  );
}

// ---------------------------------------------------------------- products

export type ProductsQuery = { q?: string; status?: string; new?: string; edit?: string; created?: string; blocked?: string };

const FILTERS = ["all", "published", "pending", "draft", "hidden", "low"] as const;
type Filter = (typeof FILTERS)[number];

export async function ProductsBody({ locale, query }: { locale: Locale; query: ProductsQuery }) {
  const tenant = await requireTenant(locale);
  const w = await getTranslations("work");
  const t = await getTranslations("products");
  const c = await getTranslations("catalog");
  const actor = tenantActor(tenant);
  if (!actor) return <NoStore text={w("noStore")} />;

  const q = query.q?.trim().slice(0, 80) || undefined;
  const filter: Filter = (FILTERS as readonly string[]).includes(query.status ?? "") ? (query.status as Filter) : "all";
  const all = await products.listProducts(actor, q);
  const qualityOfCover = (p: (typeof all)[number]) => (p.images[0] ? qualityOf(p.images[0].width, p.images[0].height) : null);
  const matches = (p: (typeof all)[number], f: Filter) =>
    f === "all" ? true : f === "low" ? qualityOfCover(p) === "low" : p.status === f;
  const counts = Object.fromEntries(FILTERS.map((f) => [f, all.filter((p) => matches(p, f)).length])) as Record<Filter, number>;
  const list = all.filter((p) => matches(p, filter));
  const items: GridItem[] = list.map((p) => ({
    id: p.id,
    name: pickText(p.name, locale),
    priceUzs: p.priceUzs,
    salePriceUzs: p.salePriceUzs,
    status: p.status,
    statusLabel: c(`status.${p.status}`),
    inStock: p.inStock,
    quality: qualityOfCover(p),
    photos: p.images.map((i) => ({ id: i.id, widths: i.widths, width: i.width, height: i.height })),
  }));
  const params = (extra: Record<string, string | undefined>) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries({ q, status: filter === "all" ? undefined : filter, ...extra })) if (v) sp.set(k, v);
    const str = sp.toString();
    return `/${locale}/products${str ? `?${str}` : ""}`;
  };
  const base = params({});
  const drawerOpen = query.new === "1" || Boolean(query.edit);

  return (
    <section className="mx-auto max-w-7xl px-4 py-6 lg:px-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold tracking-tight">{t("title")}</h1>
        <span className="text-sm text-ink-3 tabular-nums">{t("count", { n: all.length })}</span>
        <form role="search" action={`/${locale}/products`} className="ml-auto flex w-full gap-2 sm:w-auto">
          <label htmlFor="product-q" className="sr-only">
            {t("search")}
          </label>
          <input
            id="product-q"
            name="q"
            defaultValue={q}
            placeholder={t("search")}
            className="h-10 w-full rounded-[9px] border border-line-strong bg-surface px-3 text-sm outline-none focus:border-lapis focus:ring-2 focus:ring-lapis/25 sm:w-64"
          />
          {filter !== "all" && <input type="hidden" name="status" value={filter} />}
          <button className="btn btn-sm">{t("searchBtn")}</button>
        </form>
      </div>
      <nav aria-label={t("filterLabel")} className="mt-4 flex gap-1 overflow-x-auto border-b border-line">
        {FILTERS.map((f) => (
          <Link
            key={f}
            href={params({ status: f === "all" ? undefined : f })}
            aria-current={f === filter ? "page" : undefined}
            className="-mb-px flex shrink-0 items-center gap-1.5 border-b-2 border-transparent px-3 py-2.5 text-sm font-semibold whitespace-nowrap text-ink-2 hover:text-ink aria-[current=page]:border-saffron aria-[current=page]:text-ink"
          >
            {t(`filter.${f}`)}
            <span className="rounded-full bg-subtle px-1.5 text-xs text-ink-3 tabular-nums">{counts[f]}</span>
          </Link>
        ))}
      </nav>
      {!tenant.canEditCatalog && <p className="mt-4 rounded-[10px] bg-warning-soft px-4 py-3 text-sm">{t("readOnly")}</p>}

      {items.length === 0 ? (
        <p className="mt-6 rounded-[10px] border border-line bg-surface p-8 text-ink-2">{q ? t("noResults") : t("empty")}</p>
      ) : (
        <ProductGrid items={items} canReorder={tenant.canEditCatalog && !q && filter === "all"} editHref={(base.includes("?") ? `${base}&` : `${base}?`) + "edit="} />
      )}

      {drawerOpen && (
        <ProductDrawer
          locale={locale}
          actor={actor}
          canEdit={tenant.canEditCatalog}
          id={query.new === "1" ? undefined : query.edit}
          created={query.created === "1"}
          blocked={query.blocked === "hasStock"}
          closeHref={base}
        />
      )}
    </section>
  );
}
