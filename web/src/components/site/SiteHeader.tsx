// Glass header of the public site (design v2): logo, main sections, language, theme.
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { LocaleSwitcher } from "@/components/LocaleSwitcher";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import type { Locale } from "@/lib/routing";

export async function SiteHeader({ locale, path = "", active }: { locale: Locale; path?: string; active?: "stores" }) {
  const t = await getTranslations("site");
  const c = await getTranslations("common");
  return (
    <header className="glass relative z-10 mx-4 mt-4 flex items-center justify-between gap-3 rounded-full py-2.5 pr-2.5 pl-5 sm:mx-10 sm:mt-6 sm:gap-4 sm:pl-6">
      <div className="flex min-w-0 items-center gap-2 sm:gap-6">
        <Link href={`/${locale}`} className="text-[15px] font-extrabold tracking-[0.22em] sm:text-[19px] sm:tracking-[0.3em]">
          POYTAXT<span className="text-coral">.</span>
        </Link>
        <nav aria-label={t("title")} className="text-sm font-semibold">
          <Link
            href={`/${locale}/stores`}
            aria-current={active === "stores" ? "page" : undefined}
            className="rounded-full px-2.5 py-1.5 whitespace-nowrap text-ink-2 sm:px-3 hover:text-ink aria-[current=page]:bg-ink/8 aria-[current=page]:text-ink"
          >
            {t("stores")}
          </Link>
        </nav>
      </div>
      <div className="flex shrink-0 items-center gap-2.5 sm:gap-5">
        <LocaleSwitcher current={locale} path={path} />
        <ThemeToggle labels={{ day: c("themeDay"), night: c("themeNight") }} />
      </div>
    </header>
  );
}
