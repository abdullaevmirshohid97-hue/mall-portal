// Admin catalog pages (admin.[domain]): stores and categories. Route files under
// app/[locale]/admin only unwrap params. Every body reads the session, so it
// renders per request inside Suspense and calls requireStaff first.
import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { missingCardItems, pickText, storeStatus, type LocalizedText, type StoreInput, type StoreStatus } from "@/lib/catalog";
import { canAnalytics, canAudit, canCatalog, canPayments, canManageStaff, canMap, canPromotions, canReview, canScreens, type Access } from "@/lib/permissions";
import { HTML_LANG, type Locale } from "@/lib/routing";
import { STALE_DAYS } from "@/server/freshness";
import * as catalog from "@/server/catalog";
import * as moderation from "@/server/moderation";
import { countPhotoQueue, listPhotoQueue } from "@/server/store-photos";
import { PhotoStrip } from "@/components/media/PhotoStrip";
import { ReviewDecision } from "./ReviewDecision";
import { requireStaff } from "@/components/staff/require-staff";
import { ContextCard, WorkNav, WorkShell, type NavKey } from "@/components/work/WorkShell";
import { CategoryForm } from "./CategoryForm";
import { DeleteForm } from "./DeleteForm";
import { StoreForm, type StoreFormValues } from "./StoreForm";
import { StorePermsForm } from "./StorePermsForm";

type Section = "home" | "mallSales" | "returns" | "moderation" | "stores" | "categories" | "map" | "qr" | "promotions" | "promoCodes" | "screens" | "analytics" | "payments" | "audit" | "staff" | "security";

/** Menu items a role may not open are left out (F48); the server refuses them anyway. */
const GATED = ["moderation", "returns", "mallSales", "stores", "categories", "map", "qr", "promotions", "promoCodes", "screens", "analytics", "payments", "audit", "staff"] as const satisfies readonly NavKey[];

function hiddenFor(a: Access): NavKey[] {
  const open: Record<(typeof GATED)[number], boolean> = {
    moderation: canReview(a),
    // Customer returns and reviews are watched by whoever moderates (Stage 12).
    returns: canReview(a),
    stores: canCatalog(a, "view"),
    categories: canCatalog(a, "view"),
    map: canMap(a, "view"),
    qr: canMap(a, "view"),
    promotions: canPromotions(a, "view"),
    promoCodes: canPromotions(a, "view"),
    screens: canScreens(a, "view"),
    analytics: canAnalytics(a),
    mallSales: canAnalytics(a),
    payments: canPayments(a),
    audit: canAudit(a),
    staff: canManageStaff(a),
  };
  return GATED.filter((k) => !open[k]);
}

async function AdminNav({ locale, active }: { locale: Locale; active: Section }) {
  const s = await requireStaff("admin", locale, { allowWithoutTwoFactor: true });
  return <WorkNav area="admin" locale={locale} active={active} hide={hiddenFor(s.access)} />;
}

/** Panel and role under the logo: the role name, never "superadmin" for everyone. */
async function AdminContext({ locale }: { locale: Locale }) {
  const s = await requireStaff("admin", locale, { allowWithoutTwoFactor: true });
  const t = await getTranslations("work");
  const value = s.role === "superadmin" ? t("role.superadmin") : s.roleName ? pickText(s.roleName, locale) : s.role;
  return <ContextCard label={t("panel")} value={value} />;
}

export async function AdminFrame({ locale, active, children }: { locale: Locale; active: Section; children: ReactNode }) {
  const a = await getTranslations("auth");
  return (
    <WorkShell
      area="admin"
      locale={locale}
      active={active}
      context={<AdminContext locale={locale} />}
      nav={<AdminNav locale={locale} active={active} />}
      hideWhileLoading={GATED}
    >
      <Suspense fallback={<p className="mx-auto max-w-6xl px-6 py-16 text-ink-3">{a("loading")}</p>}>{children}</Suspense>
    </WorkShell>
  );
}

export async function session(locale: Locale) {
  const s = await requireStaff("admin", locale);
  return { actor: { userId: s.userId, access: s.access } satisfies catalog.Actor, access: s.access };
}

function StatusChip({ status, label }: { status: StoreStatus; label: string }) {
  const tone = { draft: "bg-ink/8 text-ink-2", published: "bg-mint/15 text-ink", hidden: "bg-sun/20 text-ink" }[status];
  return <span className={`rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap ${tone}`}>{label}</span>;
}

function Meter({ value }: { value: number }) {
  const tone = value >= 85 ? "bg-mint" : value >= 50 ? "bg-sun" : "bg-coral";
  return (
    <span className="flex items-center gap-2">
      <span className="h-1.5 w-20 overflow-hidden rounded-full bg-ink/10" aria-hidden="true">
        <span className={`block h-full rounded-full ${tone}`} style={{ width: `${value}%` }} />
      </span>
      <span className="text-xs font-semibold tabular-nums">{value}%</span>
    </span>
  );
}

export function PageHead({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
      {action}
    </div>
  );
}

// ------------------------------------------------------------------ stores

export async function StoresListBody({ locale }: { locale: Locale }) {
  const { actor, access } = await session(locale);
  const t = await getTranslations("catalog");
  const stores = (await catalog.listStores(actor)) ?? [];
  const date = new Intl.DateTimeFormat(HTML_LANG[locale], { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tashkent" });

  return (
    <section className="mx-auto max-w-6xl px-6 py-10">
      <PageHead
        title={t("storesTitle")}
        action={
          canCatalog(access, "edit") && (
            <Link href={`/${locale}/stores/new`} className="btn btn-primary">
              + {t("newStore")}
            </Link>
          )
        }
      />
      {stores.length === 0 ? (
        <p className="mt-8 rounded-[10px] border border-line bg-surface p-8 text-ink-2">{t("storesEmpty")}</p>
      ) : (
        <div className="mt-8 overflow-x-auto rounded-[10px] border border-line bg-surface">
          <table className="w-full text-left text-sm">
            <thead className="bg-subtle text-xs text-ink-3">
              <tr className="border-b border-line">
                <th className="px-5 py-3 font-semibold">{t("col.name")}</th>
                <th className="px-5 py-3 font-semibold">{t("col.unit")}</th>
                <th className="px-5 py-3 font-semibold">{t("col.status")}</th>
                <th className="px-5 py-3 font-semibold">{t("col.completeness")}</th>
                <th className="px-5 py-3 font-semibold">{t("col.updated")}</th>
              </tr>
            </thead>
            <tbody>
              {stores.map((s) => (
                <tr key={s.id} className="border-b border-line last:border-0 hover:bg-subtle">
                  <td className="px-5 py-3.5">
                    <Link href={`/${locale}/stores/${s.id}`} className="font-bold hover:text-lapis">
                      {pickText(s.name, locale)}
                    </Link>
                    <span className="block font-mono text-xs text-ink-3">{s.slug}</span>
                  </td>
                  <td className="px-5 py-3.5 tabular-nums">{s.unit ?? "—"}</td>
                  <td className="px-5 py-3.5">
                    <StatusChip status={storeStatus(s.status)} label={t(`status.${storeStatus(s.status)}`)} />
                  </td>
                  <td className="px-5 py-3.5">
                    <Meter value={s.completeness} />
                    {s.contentDays >= STALE_DAYS && (
                      <span className="mt-1 block text-xs font-semibold text-warning" data-stale={s.contentDays}>
                        {t("stale", { n: s.contentDays })}
                      </span>
                    )}
                  </td>
                  <td className="px-5 py-3.5 whitespace-nowrap text-ink-3">{date.format(s.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

async function categoryOptions(actor: catalog.Actor, locale: Locale) {
  const list = (await catalog.listCategories(actor)) ?? [];
  return list.map((c) => ({ id: c.id, name: pickText(c.name, locale) }));
}

export async function StoreNewBody({ locale }: { locale: Locale }) {
  const { actor, access } = await session(locale);
  const t = await getTranslations("catalog");
  if (!canCatalog(access, "edit")) notFound();
  const empty: StoreFormValues = { name: {}, description: {}, status: "draft", categoryIds: [] };
  return (
    <section className="mx-auto max-w-6xl px-6 py-10">
      <Link href={`/${locale}/stores`} className="text-sm font-semibold text-ink-3 hover:text-ink">
        {t("back")}
      </Link>
      <div className="mt-3">
        <PageHead title={t("newStore")} />
      </div>
      <p className="mt-2 max-w-2xl text-sm text-ink-2">{t("card.hint")}</p>
      <div className="mt-6">
        <StoreForm locale={locale} initial={empty} categories={await categoryOptions(actor, locale)} canEdit />
      </div>
    </section>
  );
}

export async function StoreEditBody({ locale, id, created }: { locale: Locale; id: string; created: boolean }) {
  const { actor, access } = await session(locale);
  const t = await getTranslations("catalog");
  const p = await getTranslations("perms");
  const store = await catalog.getStore(actor, id);
  if (!store) notFound();
  const perms = await catalog.getStorePerms(actor, store.id);

  const hours = (store.openingHours as StoreInput["openingHours"] | null) ?? undefined;
  const initial: StoreFormValues = {
    name: store.name as LocalizedText,
    description: (store.description ?? {}) as LocalizedText,
    slug: store.slug,
    unit: store.unit ?? undefined,
    phone: store.phone ?? undefined,
    telegram: store.telegram ?? undefined,
    open: hours?.daily.open,
    close: hours?.daily.close,
    status: storeStatus(store.status),
    categoryIds: store.categories.map((c) => c.categoryId),
  };
  const missing = missingCardItems({ ...initial, openingHours: hours, logoUrl: store.logoUrl });

  return (
    <section className="mx-auto max-w-6xl px-6 py-10">
      <Link href={`/${locale}/stores`} className="text-sm font-semibold text-ink-3 hover:text-ink">
        {t("back")}
      </Link>
      <div className="mt-3">
        <PageHead title={pickText(store.name, locale)} action={<StatusChip status={storeStatus(store.status)} label={t(`status.${storeStatus(store.status)}`)} />} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_300px] lg:items-start">
        <div className="grid gap-6">
          <StoreForm
            id={store.id}
            locale={locale}
            initial={initial}
            categories={await categoryOptions(actor, locale)}
            canEdit={canCatalog(access, "edit")}
            created={created}
            logoUrl={store.logoUrl}
          />
          {perms && (
            <section id="permissions" className="rounded-[10px] border border-line bg-surface p-5 sm:p-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-lg font-bold">{p("title")}</h2>
                <span className="text-xs text-ink-3">{perms.version === 0 ? p("defaults") : p("version", { n: perms.version })}</span>
              </div>
              <p className="mt-1 mb-4 text-sm text-ink-3">{p("intro")}</p>
              <StorePermsForm id={store.id} perms={perms.perms} steps={perms.steps} promoSmsMonthly={perms.promoSmsMonthly} version={perms.version} canEdit={canCatalog(access, "permissions")} />
            </section>
          )}
        </div>
        <aside className="grid gap-5 lg:sticky lg:top-6">
          <div className="glass rounded-[10px] p-5">
            <h2 className="font-bold">{t("card.title")}</h2>
            <div className="mt-3">
              <Meter value={store.completeness} />
            </div>
            <p className="mt-3 text-xs text-ink-3">{t("card.hint")}</p>
            {missing.length === 0 ? (
              <p className="mt-3 text-sm font-semibold">✓ {t("card.allDone")}</p>
            ) : (
              <ul className="mt-3 grid gap-1.5 text-sm">
                {missing.map((m) => (
                  <li key={m} className="flex items-center gap-2">
                    <span className="size-1.5 rounded-full bg-coral" aria-hidden="true" />
                    {t(`card.${m}`)}
                  </li>
                ))}
              </ul>
            )}
          </div>
          {canCatalog(access, "delete") && (
            <div className="rounded-[10px] border border-coral/30 p-5">
              <DeleteForm kind="store" id={store.id} locale={locale} />
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}

// -------------------------------------------------------------- categories

export async function CategoriesBody({ locale }: { locale: Locale }) {
  const { actor, access } = await session(locale);
  const t = await getTranslations("catalog");
  const list = (await catalog.listCategories(actor)) ?? [];

  return (
    <section className="mx-auto max-w-6xl px-6 py-10">
      <PageHead title={t("categoriesTitle")} />
      <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_420px] lg:items-start">
        {list.length === 0 ? (
          <p className="rounded-[10px] border border-line bg-surface p-8 text-ink-2">{t("categoriesEmpty")}</p>
        ) : (
          <div className="overflow-x-auto rounded-[10px] border border-line bg-surface">
            <table className="w-full text-left text-sm">
              <thead className="bg-subtle text-xs text-ink-3">
                <tr className="border-b border-line">
                  <th className="px-5 py-3 font-semibold">{t("col.name")}</th>
                  <th className="px-5 py-3 font-semibold">{t("col.sortOrder")}</th>
                  <th className="px-5 py-3 font-semibold">{t("col.stores")}</th>
                </tr>
              </thead>
              <tbody>
                {list.map((c) => {
                  const name = c.name as LocalizedText;
                  return (
                    <tr key={c.id} className="border-b border-line last:border-0 hover:bg-subtle">
                      <td className="px-5 py-3.5">
                        <Link href={`/${locale}/categories/${c.id}`} className="font-bold hover:text-lapis">
                          {pickText(name, locale)}
                        </Link>
                        <span className="block text-xs text-ink-3">
                          {[name.uz, name.cy, name.ru].filter(Boolean).join(" · ")}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 tabular-nums">{c.sortOrder}</td>
                      <td className="px-5 py-3.5 tabular-nums">{c._count.stores}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {canCatalog(access, "edit") ? (
          <div className="rounded-[10px] border border-line bg-surface p-5 sm:p-6">
            <h2 className="mb-4 text-lg font-bold">{t("newCategory")}</h2>
            <CategoryForm locale={locale} initial={{ name: {} }} />
          </div>
        ) : (
          <p className="rounded-xl bg-sun/15 px-4 py-3 text-sm">{t("readOnly")}</p>
        )}
      </div>
    </section>
  );
}

export async function CategoryEditBody({ locale, id }: { locale: Locale; id: string }) {
  const { actor, access } = await session(locale);
  const t = await getTranslations("catalog");
  const category = await catalog.getCategory(actor, id);
  if (!category) notFound();
  return (
    <section className="mx-auto max-w-3xl px-6 py-10">
      <Link href={`/${locale}/categories`} className="text-sm font-semibold text-ink-3 hover:text-ink">
        {t("back")}
      </Link>
      <div className="mt-3">
        <PageHead title={pickText(category.name, locale)} />
      </div>
      <div className="mt-6 rounded-[10px] border border-line bg-surface p-5 sm:p-6">
        {canCatalog(access, "edit") ? (
          <CategoryForm
            id={category.id}
            locale={locale}
            initial={{ name: category.name as LocalizedText, slug: category.slug, sortOrder: category.sortOrder }}
          />
        ) : (
          <p className="text-sm">{t("readOnly")}</p>
        )}
      </div>
      {canCatalog(access, "delete") && (
        <div className="mt-5 rounded-[10px] border border-coral/30 p-5">
          <DeleteForm kind="category" id={category.id} locale={locale} />
        </div>
      )}
    </section>
  );
}

// -------------------------------------------------------------------- home

export async function AdminHomeCards({ locale }: { locale: Locale }) {
  const { actor, access } = await session(locale);
  const t = await getTranslations("catalog");
  const r = await getTranslations("review");
  const [stores, categories, pending, pendingPhotos] = await Promise.all([
    catalog.listStores(actor),
    catalog.listCategories(actor),
    moderation.countReviewQueue(actor),
    countPhotoQueue(actor),
  ]);
  const reviewText = pendingPhotos ? `${r("count", { count: pending })} · ${r("photos.count", { count: pendingPhotos })}` : r("count", { count: pending });
  const hidden = new Set(hiddenFor(access));
  const cards = [
    { key: "moderation", href: `/${locale}/moderation`, title: r("title"), text: reviewText, dot: pending || pendingPhotos ? "bg-saffron" : "bg-mint" },
    { key: "stores", href: `/${locale}/stores`, title: t("nav.stores"), text: t("storesCount", { count: stores?.length ?? 0 }), dot: "bg-coral" },
    { key: "categories", href: `/${locale}/categories`, title: t("nav.categories"), text: t("categoriesCount", { count: categories?.length ?? 0 }), dot: "bg-violet" },
  ].filter((c) => !hidden.has(c.key as NavKey));
  if (cards.length === 0) return <p className="mt-8 rounded-[10px] bg-warning-soft p-5 text-sm">{t("noSections")}</p>;
  return (
    <div className="mt-8">
      <p className="eyebrow">{t("homeIntro")}</p>
      <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((c) => (
          <li key={c.href}>
            <Link href={c.href} className="block rounded-[10px] border border-line bg-surface p-5 transition hover:-translate-y-0.5 hover:shadow-lg">
              <span className="flex items-center gap-2.5 text-lg font-bold">
                <span className={`size-2.5 rounded-full ${c.dot}`} aria-hidden="true" />
                {c.title} →
              </span>
              <span className="mt-1 block text-sm text-ink-2">{c.text}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

// -------------------------------------------------------------- moderation

const formatUzs = (n: number) => new Intl.NumberFormat("ru-RU").format(n).replace(/\u00a0/g, " ");

/** Products the stores asked to publish, oldest first (F9). */
export async function ReviewQueueBody({ locale }: { locale: Locale }) {
  const { actor } = await session(locale);
  const t = await getTranslations("review");
  const c = await getTranslations("catalog");
  const [queue, photos] = await Promise.all([moderation.listReviewQueue(actor), listPhotoQueue(actor)]);
  if (queue === null || photos === null) return <section className="mx-auto max-w-6xl px-6 py-10"><p className="rounded-[10px] bg-warning-soft p-5">{c("errors.forbidden")}</p></section>;
  const date = new Intl.DateTimeFormat(HTML_LANG[locale], { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tashkent" });
  const LANGS = [["uz", "UZ"], ["cy", "ЎЗ"], ["ru", "RU"]] as const;

  return (
    <section className="mx-auto max-w-6xl px-6 py-10">
      <PageHead title={t("title")} action={<span className="text-sm text-ink-2">{t("count", { count: queue.length })}</span>} />
      <p className="mt-2 max-w-3xl text-sm text-ink-2">{t("intro")}</p>
      {queue.length === 0 ? (
        <p className="mt-8 rounded-[10px] border border-line bg-surface p-8 text-ink-2">✓ {t("empty")}</p>
      ) : (
        <ul className="mt-8 grid gap-5">
          {queue.map((p) => (
            <li key={p.id} className="grid gap-5 rounded-[12px] border border-line bg-surface p-5 shadow-sm lg:grid-cols-[1fr_320px]">
              <div className="grid min-w-0 gap-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold tracking-wide text-ink-3 uppercase">
                      {pickText(p.store.name, locale)}
                      {p.store.unit ? ` · ${p.store.unit}` : ""}
                    </p>
                    <h2 className="text-lg font-bold">{pickText(p.name, locale)}</h2>
                  </div>
                  <span className="text-[15px] tabular-nums">
                    <b>{formatUzs(p.salePriceUzs ?? p.priceUzs)}</b> <span className="text-xs text-ink-3">so&apos;m</span>
                    {p.salePriceUzs && <s className="ml-1.5 text-xs text-ink-3">{formatUzs(p.priceUzs)}</s>}
                  </span>
                </div>
                <PhotoStrip photos={p.images.map((i) => ({ id: i.id, widths: i.widths, width: i.width, height: i.height }))} title={pickText(p.name, locale)} size={120} />
                <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
                  {LANGS.map(([l, label]) => (
                    <div key={l} className="contents">
                      <dt className="font-semibold text-ink-3">{label}</dt>
                      <dd>
                        <b className="font-semibold">{p.name[l] || "—"}</b>
                        {p.description[l] && <span className="mt-0.5 block text-ink-2">{p.description[l]}</span>}
                      </dd>
                    </div>
                  ))}
                  <dt className="font-semibold text-ink-3">{t("category")}</dt>
                  <dd>{p.category ? pickText(p.category.name, locale) : "—"}</dd>
                  <dt className="font-semibold text-ink-3">MXIK</dt>
                  <dd className="font-mono">{p.mxik ?? "—"}</dd>
                </dl>
              </div>
              <div className="grid content-start gap-3 border-line lg:border-l lg:pl-5">
                <p className="text-xs text-ink-3">{t("sentAt", { date: date.format(p.updatedAt) })}</p>
                <ReviewDecision id={p.id} seen={p.updatedAt.toISOString()} />
              </div>
            </li>
          ))}
        </ul>
      )}

      {/* Store interior photos (F51): each photo is decided on its own. */}
      <div className="mt-12 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-xl font-bold">{t("photos.title")}</h2>
        <span className="text-sm text-ink-2">{t("photos.count", { count: photos.length })}</span>
      </div>
      <p className="mt-2 max-w-3xl text-sm text-ink-2">{t("photos.intro")}</p>
      {photos.length === 0 ? (
        <p className="mt-5 rounded-[10px] border border-line bg-surface p-6 text-ink-2">✓ {t("photos.empty")}</p>
      ) : (
        <ul className="mt-5 grid gap-5 md:grid-cols-2">
          {photos.map((ph) => (
            <li key={ph.id} className="grid content-start gap-4 rounded-[12px] border border-line bg-surface p-5 shadow-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-bold">
                  {pickText(ph.store.name, locale)}
                  {ph.store.unit ? <span className="font-normal text-ink-3"> · {ph.store.unit}</span> : null}
                </p>
                <span className="text-xs text-ink-3 tabular-nums">
                  {ph.width}×{ph.height}
                </span>
              </div>
              <PhotoStrip photos={[{ id: ph.id, widths: ph.widths, width: ph.width, height: ph.height }]} title={pickText(ph.store.name, locale)} size={240} ratio={4 / 3} />
              <p className="text-xs text-ink-3">{t("sentAt", { date: date.format(ph.updatedAt) })}</p>
              <ReviewDecision id={ph.id} kind="photo" />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
