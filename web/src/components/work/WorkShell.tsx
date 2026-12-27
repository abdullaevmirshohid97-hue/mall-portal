// Work frame for admin.[domain] and kabinet.[domain] (design v8 "Lola"): white
// sidebar with a violet active item on the left (top bar on phones), a white top
// bar with the screen's quick actions, and the canvas. Every task starts from here in 1–3 clicks (docs/design/concept-v3-work.html).
import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { StaffArea } from "@/lib/areas";
import { LOCALES, type Locale } from "@/lib/routing";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { SignOutButton } from "@/components/staff/SignOutButton";
import { NavIcon, type IconName } from "./icons";
import { WorkShortcuts } from "./WorkShortcuts";

export type NavKey =
  | "home"
  | "sales"
  | "journal"
  | "customers"
  | "mallSales"
  | "products"
  | "photos"
  | "stock"
  | "promotions"
  | "promoCodes"
  | "orders"
  | "returns"
  | "reviews"
  | "payments"
  | "staff"
  | "stores"
  | "categories"
  | "map"
  | "qr"
  | "screens"
  | "analytics"
  | "audit"
  | "moderation"
  | "security";

type NavItem = { key: NavKey; href?: string; icon: IconName; shortcut?: string };
type NavGroup = { title?: "work" | "team" | "catalog" | "center"; items: NavItem[] };

/** Items without href are planned sections: shown, but marked "soon" and not clickable. */
function navFor(area: StaffArea, locale: Locale): NavGroup[] {
  const p = `/${locale}`;
  if (area === "cabinet") {
    return [
      { items: [{ key: "home", href: p, icon: "home" }] },
      {
        title: "work",
        items: [
          { key: "sales", href: `${p}/sales`, icon: "till", shortcut: "S" },
          { key: "journal", href: `${p}/journal`, icon: "chart" },
          { key: "customers", href: `${p}/customers`, icon: "people" },
          { key: "products", href: `${p}/products`, icon: "box", shortcut: "T" },
          { key: "photos", href: `${p}/photos`, icon: "photo" },
          { key: "stock", href: `${p}/stock`, icon: "warehouse" },
          { key: "promotions", href: `${p}/promotions`, icon: "tag", shortcut: "A" },
          { key: "promoCodes", href: `${p}/promo-codes`, icon: "ticket", shortcut: "P" },
          { key: "orders", href: `${p}/orders`, icon: "cart" },
          { key: "returns", href: `${p}/returns`, icon: "undo" },
          { key: "reviews", href: `${p}/reviews`, icon: "star" },
        ],
      },
      {
        title: "team",
        items: [
          { key: "payments", href: `${p}/payments`, icon: "card" },
          { key: "staff", href: `${p}/staff`, icon: "people" },
          { key: "security", href: `${p}/security`, icon: "shield" },
        ],
      },
    ];
  }
  return [
    { items: [{ key: "home", href: p, icon: "home" }] },
    {
      title: "catalog",
      items: [
        { key: "moderation", href: `${p}/moderation`, icon: "check" },
        { key: "stores", href: `${p}/stores`, icon: "store" },
        { key: "categories", href: `${p}/categories`, icon: "grid" },
        { key: "map", href: `${p}/map`, icon: "map", shortcut: "X" },
        { key: "qr", href: `${p}/qr`, icon: "qr" },
        { key: "promotions", href: `${p}/promotions`, icon: "tag" },
        { key: "promoCodes", href: `${p}/promo-codes`, icon: "ticket" },
      ],
    },
    {
      title: "center",
      items: [
        { key: "screens", href: `${p}/screens`, icon: "screen" },
        { key: "analytics", href: `${p}/analytics`, icon: "chart" },
        { key: "mallSales", href: `${p}/sales`, icon: "till" },
        { key: "payments", href: `${p}/payments`, icon: "card" },
        { key: "returns", href: `${p}/returns`, icon: "undo" },
        { key: "staff", href: `${p}/staff`, icon: "people" },
        { key: "audit", href: `${p}/audit`, icon: "history" },
        { key: "security", href: `${p}/security`, icon: "shield" },
      ],
    },
  ];
}

const SHORT: Record<Locale, string> = { uz: "UZ", cy: "ЎЗ", ru: "RU" };

export async function WorkShell({
  area,
  locale,
  active,
  context,
  quick,
  nav,
  hideWhileLoading,
  children,
}: {
  area: StaffArea;
  locale: Locale;
  active?: NavKey;
  /** Card under the logo (store or panel + role). Reads the session, so it is
   *  rendered inside its own Suspense boundary. Use <ContextCard>. */
  context?: ReactNode;
  /** Quick actions on the right of the top bar; the main one uses .btn-primary. */
  quick?: ReactNode;
  /** A menu that depends on the session (the cabinet hides sections the store
   *  may not use). Rendered in Suspense; until then gated items are left out. */
  nav?: ReactNode;
  /** Items left out of the menu while `nav` is loading. */
  hideWhileLoading?: readonly NavKey[];
  children: ReactNode;
}) {
  const c = await getTranslations("common");
  const groups = navFor(area, locale);
  // Only working sections get a live shortcut; "soon" items show none.
  const shortcuts = Object.fromEntries(
    groups.flatMap((g) => g.items).flatMap((i) => (i.shortcut && i.href ? [[i.shortcut, i.href]] : [])),
  );

  return (
    <div className="work flex min-h-dvh flex-1 flex-col lg:grid lg:grid-cols-[240px_1fr]">
      <WorkShortcuts keys={shortcuts} />
      <aside className="flex flex-col gap-1 border-line bg-chrome px-3 py-4 text-chrome-text lg:sticky lg:top-0 lg:h-dvh lg:border-r">
        <div className="flex items-center justify-between px-2 pb-3 lg:pb-4">
          <Link href={`/${locale}`} className="flex items-center gap-2.5 text-[17px] font-black text-chrome-strong">
            <span className="bg-grad grid size-8 place-items-center rounded-[10px] text-[15px] font-black" aria-hidden="true">
              P
            </span>
            poytaxt
          </Link>
          <div className="flex items-center gap-2 lg:hidden">
            <ChromeLocales locale={locale} label={c("language")} />
          </div>
        </div>
        {context && <Suspense fallback={null}>{context}</Suspense>}
        {nav ? (
          <Suspense fallback={<WorkNav area={area} locale={locale} active={active} hide={hideWhileLoading} />}>{nav}</Suspense>
        ) : (
          <WorkNav area={area} locale={locale} active={active} />
        )}
        <div className="mt-auto hidden flex-col gap-3 border-t border-chrome-line px-2.5 pt-3 lg:flex">
          <div className="flex items-center justify-between">
            <ChromeLocales locale={locale} label={c("language")} />
            <ThemeToggle
              labels={{ day: c("themeDay"), night: c("themeNight") }}
              className="grid size-8 place-items-center rounded-lg border border-chrome-line text-chrome-text hover:text-chrome-strong"
            />
          </div>
          <SignOutButton locale={locale} tone="chrome" />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header
          className={`flex min-h-16 flex-wrap items-center gap-3 border-b border-line bg-surface px-4 py-3 lg:px-6 ${quick ? "" : "lg:hidden"}`}
        >
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {quick}
            <span className="lg:hidden">
              <ThemeToggle
                labels={{ day: c("themeDay"), night: c("themeNight") }}
                className="grid size-10 place-items-center rounded-xl border border-line-strong text-ink"
              />
            </span>
            <span className="lg:hidden">
              <SignOutButton locale={locale} />
            </span>
          </div>
        </header>
        <main className="flex-1">{children}</main>
      </div>
    </div>
  );
}

/** The sidebar menu. `hide` leaves items out entirely (not "soon": the store may not use them). */
export async function WorkNav({
  area,
  locale,
  active,
  hide,
}: {
  area: StaffArea;
  locale: Locale;
  active?: NavKey;
  hide?: readonly NavKey[];
}) {
  const t = await getTranslations("work");
  const groups = navFor(area, locale)
    .map((g) => ({ ...g, items: g.items.filter((i) => !hide?.includes(i.key)) }))
    .filter((g) => g.items.length > 0);
  return (
    <nav aria-label={t("menu")} className="max-lg:-mx-3 max-lg:overflow-x-auto max-lg:px-3">
      <div className="flex gap-1 lg:flex-col">
        {groups.map((group, gi) => (
          <div key={gi} className="flex gap-1 lg:flex-col">
            {group.title && (
              <div className="px-2.5 pt-3 pb-1.5 text-[11px] tracking-[0.08em] text-chrome-mute uppercase max-lg:hidden">
                {t(`group.${group.title}`)}
              </div>
            )}
            {group.items.map((item) => (
              <NavLink key={item.key} item={item} active={item.key === active} label={t(`nav.${item.key}`)} soon={t("soon")} />
            ))}
          </div>
        ))}
      </div>
    </nav>
  );
}

function NavLink({ item, active, label, soon }: { item: NavItem; active: boolean; label: string; soon: string }) {
  const base = "flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-bold whitespace-nowrap";
  if (!item.href) {
    return (
      <span className={`${base} cursor-default text-chrome-mute`} aria-disabled="true" title={soon}>
        <NavIcon name={item.icon} />
        {label}
        <span className="ml-auto rounded border border-chrome-line px-1.5 text-[10px] max-lg:hidden">{soon}</span>
      </span>
    );
  }
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={`${base} text-chrome-text hover:bg-chrome-2 hover:text-chrome-strong aria-[current=page]:bg-chrome-2 aria-[current=page]:text-chrome-strong`}
    >
      <NavIcon name={item.icon} />
      {label}
      {item.shortcut && item.href && (
        <kbd className="ml-auto rounded border border-chrome-line px-1.5 font-mono text-[11px] text-chrome-mute max-lg:hidden">{item.shortcut}</kbd>
      )}
    </Link>
  );
}

function ChromeLocales({ locale, label }: { locale: Locale; label: string }) {
  return (
    <nav aria-label={label} className="flex gap-2.5 text-xs">
      {LOCALES.map((l) => (
        <a
          key={l}
          href={`/${l}`}
          hrefLang={l === "cy" ? "uz-Cyrl" : l === "uz" ? "uz-Latn" : "ru"}
          aria-current={l === locale ? "true" : undefined}
          className={l === locale ? "font-black text-chrome-strong" : "text-chrome-mute hover:text-chrome-strong"}
        >
          {SHORT[l]}
        </a>
      ))}
    </nav>
  );
}

export function ContextCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="mb-2 rounded-[14px] border border-chrome-line bg-chrome-2 px-3 py-2.5 text-[13px] lg:mb-3">
      <small className="block text-[11px] text-chrome-mute">{label}</small>
      <b className="font-extrabold text-ink">{value}</b>
    </div>
  );
}
