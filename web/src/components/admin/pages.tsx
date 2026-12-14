// Admin catalog pages (admin.[domain]): stores and categories. Route files under
// app/[locale]/admin only unwrap params. Every body reads the session, so it
// renders per request inside Suspense and calls requireStaff first.
import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { missingCardItems, pickText, type LocalizedText, type StoreInput, type StoreStatus } from "@/lib/catalog";
import { canCatalog } from "@/lib/permissions";
import { HTML_LANG, type Locale } from "@/lib/routing";
import * as catalog from "@/server/catalog";
import { requireStaff } from "@/components/staff/require-staff";
import { SignOutButton } from "@/components/staff/SignOutButton";
import { StaffShell } from "@/components/staff/StaffShell";
import { CategoryForm } from "./CategoryForm";
import { DeleteForm } from "./DeleteForm";
import { StoreForm, type StoreFormValues } from "./StoreForm";

type Section = "home" | "stores" | "categories" | "security";

async function AdminNav({ locale, active }: { locale: Locale; active: Section }) {
  const t = await getTranslations("catalog.nav");
  const items: [Section, string][] = [
    ["home", `/${locale}`],
    ["stores", `/${locale}/stores`],
    ["categories", `/${locale}/categories`],
    ["security", `/${locale}/security`],
  ];
  return (
    <nav aria-label="Admin" className="border-b border-line bg-surface/70 px-6">
      <ul className="mx-auto flex max-w-6xl gap-1 overflow-x-auto">
        {items.map(([key, href]) => (
          <li key={key}>
            <Link
              href={href}
              aria-current={key === active ? "page" : undefined}
              className="inline-block border-b-2 border-transparent px-3 py-3 text-sm font-semibold whitespace-nowrap text-ink-3 hover:text-ink aria-[current=page]:border-coral aria-[current=page]:text-ink"
            >
              {t(key)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export async function AdminFrame({ locale, active, children }: { locale: Locale; active: Section; children: ReactNode }) {
  const t = await getTranslations("admin");
  const a = await getTranslations("auth");
  return (
    <StaffShell
      locale={locale}
      label={t("title")}
      actions={<SignOutButton locale={locale} />}
      nav={<AdminNav locale={locale} active={active} />}
    >
      <Suspense fallback={<p className="mx-auto max-w-6xl px-6 py-16 text-ink-3">{a("loading")}</p>}>{children}</Suspense>
    </StaffShell>
  );
}

async function session(locale: Locale) {
  const s = await requireStaff("admin", locale);
  return { actor: { userId: s.userId, role: s.role } as catalog.Actor, role: s.role };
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

function PageHead({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <h1 className="text-3xl font-extrabold tracking-tight">{title}</h1>
      {action}
    </div>
  );
}

// ------------------------------------------------------------------ stores

export async function StoresListBody({ locale }: { locale: Locale }) {
  const { actor, role } = await session(locale);
  const t = await getTranslations("catalog");
  const stores = (await catalog.listStores(actor)) ?? [];
  const date = new Intl.DateTimeFormat(HTML_LANG[locale], { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tashkent" });

  return (
    <section className="mx-auto max-w-6xl px-6 py-10">
      <PageHead
        title={t("storesTitle")}
        action={
          canCatalog(role, "edit") && (
            <Link href={`/${locale}/stores/new`} className="btn btn-primary">
              + {t("newStore")}
            </Link>
          )
        }
      />
      {stores.length === 0 ? (
        <p className="mt-8 rounded-[22px] border border-line bg-surface p-8 text-ink-2">{t("storesEmpty")}</p>
      ) : (
        <div className="mt-8 overflow-x-auto rounded-[22px] border border-line bg-surface">
          <table className="w-full text-left text-sm">
            <thead className="text-xs tracking-wider text-ink-3 uppercase">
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
                <tr key={s.id} className="border-b border-line last:border-0 hover:bg-canvas/60">
                  <td className="px-5 py-3.5">
                    <Link href={`/${locale}/stores/${s.id}`} className="font-bold hover:text-coral-ink">
                      {pickText(s.name, locale)}
                    </Link>
                    <span className="block font-mono text-xs text-ink-3">{s.slug}</span>
                  </td>
                  <td className="px-5 py-3.5 tabular-nums">{s.unit ?? "—"}</td>
                  <td className="px-5 py-3.5">
                    <StatusChip status={s.status} label={t(`status.${s.status}`)} />
                  </td>
                  <td className="px-5 py-3.5">
                    <Meter value={s.completeness} />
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
  const { actor, role } = await session(locale);
  const t = await getTranslations("catalog");
  if (!canCatalog(role, "edit")) notFound();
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
  const { actor, role } = await session(locale);
  const t = await getTranslations("catalog");
  const store = await catalog.getStore(actor, id);
  if (!store) notFound();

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
    status: store.status,
    categoryIds: store.categories.map((c) => c.categoryId),
  };
  const missing = missingCardItems({ ...initial, openingHours: hours, logoUrl: store.logoUrl });

  return (
    <section className="mx-auto max-w-6xl px-6 py-10">
      <Link href={`/${locale}/stores`} className="text-sm font-semibold text-ink-3 hover:text-ink">
        {t("back")}
      </Link>
      <div className="mt-3">
        <PageHead title={pickText(store.name, locale)} action={<StatusChip status={store.status} label={t(`status.${store.status}`)} />} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_300px] lg:items-start">
        <StoreForm
          id={store.id}
          locale={locale}
          initial={initial}
          categories={await categoryOptions(actor, locale)}
          canEdit={canCatalog(role, "edit")}
          created={created}
        />
        <aside className="grid gap-5 lg:sticky lg:top-6">
          <div className="glass rounded-[22px] p-5">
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
          {canCatalog(role, "delete") && (
            <div className="rounded-[22px] border border-coral/30 p-5">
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
  const { actor, role } = await session(locale);
  const t = await getTranslations("catalog");
  const list = (await catalog.listCategories(actor)) ?? [];

  return (
    <section className="mx-auto max-w-6xl px-6 py-10">
      <PageHead title={t("categoriesTitle")} />
      <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_420px] lg:items-start">
        {list.length === 0 ? (
          <p className="rounded-[22px] border border-line bg-surface p-8 text-ink-2">{t("categoriesEmpty")}</p>
        ) : (
          <div className="overflow-x-auto rounded-[22px] border border-line bg-surface">
            <table className="w-full text-left text-sm">
              <thead className="text-xs tracking-wider text-ink-3 uppercase">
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
                    <tr key={c.id} className="border-b border-line last:border-0 hover:bg-canvas/60">
                      <td className="px-5 py-3.5">
                        <Link href={`/${locale}/categories/${c.id}`} className="font-bold hover:text-coral-ink">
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
        {canCatalog(role, "edit") ? (
          <div className="rounded-[22px] border border-line bg-surface p-5 sm:p-6">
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
  const { actor, role } = await session(locale);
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
      <div className="mt-6 rounded-[22px] border border-line bg-surface p-5 sm:p-6">
        {canCatalog(role, "edit") ? (
          <CategoryForm
            id={category.id}
            locale={locale}
            initial={{ name: category.name as LocalizedText, slug: category.slug, sortOrder: category.sortOrder }}
          />
        ) : (
          <p className="text-sm">{t("readOnly")}</p>
        )}
      </div>
      {canCatalog(role, "delete") && (
        <div className="mt-5 rounded-[22px] border border-coral/30 p-5">
          <DeleteForm kind="category" id={category.id} locale={locale} />
        </div>
      )}
    </section>
  );
}

// -------------------------------------------------------------------- home

export async function AdminHomeCards({ locale }: { locale: Locale }) {
  const { actor } = await session(locale);
  const t = await getTranslations("catalog");
  const [stores, categories] = await Promise.all([catalog.listStores(actor), catalog.listCategories(actor)]);
  const cards = [
    { href: `/${locale}/stores`, title: t("nav.stores"), text: t("storesCount", { count: stores?.length ?? 0 }), dot: "bg-coral" },
    { href: `/${locale}/categories`, title: t("nav.categories"), text: t("categoriesCount", { count: categories?.length ?? 0 }), dot: "bg-violet" },
  ];
  return (
    <div className="mt-8">
      <p className="eyebrow">{t("homeIntro")}</p>
      <ul className="mt-4 grid gap-4 sm:grid-cols-2">
        {cards.map((c) => (
          <li key={c.href}>
            <Link href={c.href} className="block rounded-[22px] border border-line bg-surface p-5 transition hover:-translate-y-0.5 hover:shadow-lg">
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
