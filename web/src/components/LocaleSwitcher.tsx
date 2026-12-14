import { getTranslations } from "next-intl/server";
import { LOCALES, type Locale } from "@/lib/routing";

const LABELS: Record<Locale, string> = { uz: "O'zbek", cy: "Ўзбек", ru: "Русский" };
const SHORT: Record<Locale, string> = { uz: "UZ", cy: "ЎЗ", ru: "RU" };

// Links point to the area's home in each language (deep links come later).
export async function LocaleSwitcher({ current }: { current: Locale }) {
  const t = await getTranslations("common");
  return (
    <nav aria-label={t("language")} className="flex gap-3 text-sm">
      {LOCALES.map((locale) => (
        <a
          key={locale}
          href={`/${locale}`}
          hrefLang={locale === "cy" ? "uz-Cyrl" : locale === "uz" ? "uz-Latn" : "ru"}
          aria-current={locale === current ? "true" : undefined}
          className={locale === current ? "font-bold text-ink" : "text-ink-3 hover:text-ink"}
        >
          {/* Short codes on narrow screens; the full name stays for screen readers. */}
          <span className="sm:hidden" aria-hidden="true">{SHORT[locale]}</span>
          <span className="max-sm:sr-only">{LABELS[locale]}</span>
        </a>
      ))}
    </nav>
  );
}
