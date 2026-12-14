import { getTranslations } from "next-intl/server";
import { LOCALES, type Locale } from "@/lib/routing";

const LABELS: Record<Locale, string> = { uz: "O'zbek", cy: "Ўзбек", ru: "Русский" };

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
          className={locale === current ? "text-gold font-semibold" : "opacity-70 hover:opacity-100"}
        >
          {LABELS[locale]}
        </a>
      ))}
    </nav>
  );
}
