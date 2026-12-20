import { Suspense } from "react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { SitePromotionBody, promotionMeta } from "@/components/promotions/pages";
import { SiteHeader } from "@/components/site/SiteHeader";
import { Scene } from "@/components/ui/Scene";
import { isLocale } from "@/lib/routing";

export async function generateMetadata({ params }: PageProps<"/[locale]/site/promotions/[id]">): Promise<Metadata> {
  const { locale, id } = await params;
  if (!isLocale(locale)) return {};
  const s = await getTranslations({ locale, namespace: "site" });
  const meta = await promotionMeta(locale, id);
  return meta ? { title: `${meta.title} — ${s("title")}`, description: meta.description } : { title: s("title") };
}

export default function PromotionPage(props: PageProps<"/[locale]/site/promotions/[id]">) {
  return (
    <main className="relative isolate flex-1 overflow-hidden">
      <Scene />
      <Suspense fallback={null}>
        <Body {...props} />
      </Suspense>
    </main>
  );
}

async function Body({ params }: PageProps<"/[locale]/site/promotions/[id]">) {
  const { locale, id } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return (
    <>
      <SiteHeader locale={locale} path="/promotions" active="promotions" />
      <SitePromotionBody locale={locale} id={id} />
    </>
  );
}
