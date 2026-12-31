// Header of the public site (design v8 "Lola", white card): logo, main sections, cart and
// "my orders" (Stage 10), language, theme.
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { LocaleSwitcher } from "@/components/LocaleSwitcher";
import { CartLink } from "@/components/shop/CartLink";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import type { Locale } from "@/lib/routing";

export async function SiteHeader({ locale, path = "", active }: { locale: Locale; path?: string; active?: "stores" | "map" | "promotions" }) {
  const t = await getTranslations("site");
  const c = await getTranslations("common");
  return (
    <header className="glass relative z-10 mx-4 mt-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-[20px] py-2.5 pr-2.5 pl-4 sm:mx-10 sm:mt-6 sm:flex-nowrap sm:gap-4 sm:pl-4">
      <div className="contents sm:flex sm:min-w-0 sm:items-center sm:gap-6">
        <Link href={`/${locale}`} className="flex items-center gap-2 text-[18px] font-black text-violet sm:text-[21px]">
          <span className="bg-grad grid size-8 place-items-center rounded-[10px] text-[16px] sm:size-9 sm:text-[18px]" aria-hidden="true">
            P
          </span>
          poytaxt
        </Link>
        <nav aria-label={t("title")} className="order-last -ml-2.5 flex w-full gap-1 text-sm font-semibold sm:order-none sm:ml-0 sm:w-auto">
          <Link
            href={`/${locale}/stores`}
            aria-current={active === "stores" ? "page" : undefined}
            className="rounded-xl px-2.5 py-1.5 font-bold whitespace-nowrap text-ink-2 sm:px-3 hover:bg-violet-soft hover:text-violet aria-[current=page]:bg-violet-soft aria-[current=page]:text-violet"
          >
            {t("stores")}
          </Link>
          <Link
            href={`/${locale}/map`}
            aria-current={active === "map" ? "page" : undefined}
            className="rounded-xl px-2.5 py-1.5 font-bold whitespace-nowrap text-ink-2 sm:px-3 hover:bg-violet-soft hover:text-violet aria-[current=page]:bg-violet-soft aria-[current=page]:text-violet"
          >
            {t("map")}
          </Link>
          <Link
            href={`/${locale}/promotions`}
            aria-current={active === "promotions" ? "page" : undefined}
            className="rounded-xl px-2.5 py-1.5 font-bold whitespace-nowrap text-ink-2 sm:px-3 hover:bg-violet-soft hover:text-violet aria-[current=page]:bg-violet-soft aria-[current=page]:text-violet"
          >
            {t("promos")}
          </Link>
        </nav>
      </div>
      <div className="flex shrink-0 items-center gap-2.5 sm:gap-5">
        <CartLink locale={locale} />
        <LocaleSwitcher current={locale} path={path} />
        <ThemeToggle labels={{ day: c("themeDay"), night: c("themeNight") }} />
      </div>
    </header>
  );
}
