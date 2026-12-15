import { Suspense } from "react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/site/SiteHeader";
import { MapBody } from "@/components/site-map/MapBody";
import { isLocale, type Locale } from "@/lib/routing";

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v.slice(0, 80) : undefined);

export async function generateMetadata({ params }: PageProps<"/[locale]/site/map">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = await getTranslations({ locale, namespace: "site" });
  return { title: `${t("mapPage.title")} — ${t("title")}`, description: t("mapPage.lead") };
}

export default async function MapPage({ params, searchParams }: PageProps<"/[locale]/site/map">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return (
    <main className="relative isolate flex-1">
      <SiteHeader locale={locale} path="/map" active="map" />
      {/* ?store, ?floor, ?c, ?from and ?lift are request-time data: read them inside Suspense. */}
      <Suspense fallback={null}>
        <Body locale={locale} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Body({ locale, searchParams }: { locale: Locale; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  return <MapBody locale={locale} initial={{ store: one(sp.store), floor: one(sp.floor), category: one(sp.c), from: one(sp.from), lift: one(sp.lift) }} />;
}
