import { getTranslations } from "next-intl/server";
import { LOCALES, type Locale } from "@/lib/routing";

const LABELS: Record<Locale, string> = { uz: "O'zbek", cy: "Ўзбек", ru: "Русский" };
const SHORT: Record<Locale, string> = { uz: "UZ", cy: "ЎЗ", ru: "RU" };

// Links point to the same page in each language when `path` is given
// (e.g. "/stores/sharq-libos"), otherwise to the area's home.
export async function LocaleSwitcher({ current, path = "" }: { current: Locale; path?: string }) {
  const t = await getTranslations("common");
  return (
    <nav aria-label={t("language")} className="flex gap-3 text-sm">
      {LOCALES.map((locale) => (
        <a
          key={locale}
          href={`/${locale}${path}`}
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
