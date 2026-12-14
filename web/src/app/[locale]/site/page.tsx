import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { LocaleSwitcher } from "@/components/LocaleSwitcher";
import { isLocale } from "@/lib/routing";

export default async function SiteHome({ params }: PageProps<"/[locale]/site">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("site");
  const c = await getTranslations("common");

  return (
    <main className="flex-1 bg-navy text-paper">
      <header className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-6">
        <span className="font-serif text-2xl tracking-[0.3em] text-gold-light">POYTAXT</span>
        <LocaleSwitcher current={locale} />
      </header>
      <section className="mx-auto max-w-6xl px-6 py-16 md:py-24">
        <h1 className="font-serif text-4xl leading-tight sm:text-5xl md:text-7xl">{t("title")}</h1>
        <p className="mt-6 max-w-xl text-lg text-paper/80">{t("tagline")}</p>
        <ul className="mt-12 flex flex-wrap gap-4">
          {(["stores", "map", "promos"] as const).map((key) => (
            <li key={key} className="rounded-full border border-line px-5 py-2 text-gold-light">
              {t(key)}
            </li>
          ))}
        </ul>
        <p className="mt-16 text-sm text-paper/50">{c("soon")}</p>
      </section>
    </main>
  );
}
