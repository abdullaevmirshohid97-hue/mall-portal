import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { LocaleSwitcher } from "@/components/LocaleSwitcher";
import { isLocale } from "@/lib/routing";

export default async function CabinetHome({ params }: PageProps<"/[locale]/cabinet">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("cabinet");
  const c = await getTranslations("common");

  return (
    <main className="flex-1 bg-sand">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-ink/10 bg-paper px-6 py-4">
        <span className="font-serif text-xl tracking-[0.2em] text-gold-text">POYTAXT</span>
        <LocaleSwitcher current={locale} />
      </header>
      <section className="mx-auto max-w-4xl px-6 py-16">
        <h1 className="font-serif text-4xl">{t("title")}</h1>
        <p className="mt-2 text-ink/70">{t("subtitle")}</p>
        <p className="mt-10 rounded-lg border border-ink/10 bg-paper p-6 text-sm">{c("soon")}</p>
      </section>
    </main>
  );
}
