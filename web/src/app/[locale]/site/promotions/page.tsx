import { Suspense } from "react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { SitePromotionsBody } from "@/components/promotions/pages";
import { SiteHeader } from "@/components/site/SiteHeader";
import { Scene } from "@/components/ui/Scene";
import { isLocale } from "@/lib/routing";

export async function generateMetadata({ params }: PageProps<"/[locale]/site/promotions">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = await getTranslations({ locale, namespace: "promotions" });
  const s = await getTranslations({ locale, namespace: "site" });
  return { title: `${t("siteTitle")} — ${s("title")}`, description: t("siteIntro") };
}

export default async function PromotionsPage({ params }: PageProps<"/[locale]/site/promotions">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return (
    <main className="relative isolate flex-1 overflow-hidden">
      <Scene />
      <SiteHeader locale={locale} path="/promotions" active="promotions" />
      {/* Which promotions run depends on the clock: render per request. */}
      <Suspense fallback={null}>
        <SitePromotionsBody locale={locale} />
      </Suspense>
    </main>
  );
}
