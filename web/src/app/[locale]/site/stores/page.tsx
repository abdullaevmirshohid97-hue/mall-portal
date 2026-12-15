import { Suspense } from "react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/site/SiteHeader";
import { DirectoryBody } from "@/components/site/pages";
import { Scene } from "@/components/ui/Scene";
import { isLocale, type Locale } from "@/lib/routing";
import { MAX_QUERY } from "@/lib/search";

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

export async function generateMetadata({ params }: PageProps<"/[locale]/site/stores">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = await getTranslations({ locale, namespace: "site" });
  return { title: `${t("directory.title")} — ${t("title")}`, description: t("directory.lead") };
}

export default async function Stores({ params, searchParams }: PageProps<"/[locale]/site/stores">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return (
    <main className="relative isolate flex-1 overflow-hidden">
      <Scene />
      <SiteHeader locale={locale} path="/stores" active="stores" />
      {/* ?q and ?c are request-time data: read them inside Suspense. */}
      <Suspense fallback={null}>
        <Body locale={locale} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Body({ locale, searchParams }: { locale: Locale; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  return <DirectoryBody locale={locale} q={(one(sp.q) ?? "").slice(0, MAX_QUERY)} category={one(sp.c)} />;
}
