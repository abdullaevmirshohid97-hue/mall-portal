// Glass header of the public site (design v2): logo, main sections, cart and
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
    <header className="glass relative z-10 mx-4 mt-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-[26px] py-2.5 pr-2.5 pl-5 sm:mx-10 sm:mt-6 sm:flex-nowrap sm:gap-4 sm:rounded-full sm:pl-6">
      <div className="contents sm:flex sm:min-w-0 sm:items-center sm:gap-6">
        <Link href={`/${locale}`} className="text-[15px] font-extrabold tracking-[0.22em] sm:text-[19px] sm:tracking-[0.3em]">
          POYTAXT<span className="text-coral">.</span>
        </Link>
        <nav aria-label={t("title")} className="order-last -ml-2.5 flex w-full gap-1 text-sm font-semibold sm:order-none sm:ml-0 sm:w-auto">
          <Link
            href={`/${locale}/stores`}
            aria-current={active === "stores" ? "page" : undefined}
            className="rounded-full px-2.5 py-1.5 whitespace-nowrap text-ink-2 sm:px-3 hover:text-ink aria-[current=page]:bg-ink/8 aria-[current=page]:text-ink"
          >
            {t("stores")}
          </Link>
          <Link
            href={`/${locale}/map`}
            aria-current={active === "map" ? "page" : undefined}
            className="rounded-full px-2.5 py-1.5 whitespace-nowrap text-ink-2 sm:px-3 hover:text-ink aria-[current=page]:bg-ink/8 aria-[current=page]:text-ink"
          >
            {t("map")}
          </Link>
          <Link
            href={`/${locale}/promotions`}
            aria-current={active === "promotions" ? "page" : undefined}
            className="rounded-full px-2.5 py-1.5 whitespace-nowrap text-ink-2 sm:px-3 hover:text-ink aria-[current=page]:bg-ink/8 aria-[current=page]:text-ink"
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
