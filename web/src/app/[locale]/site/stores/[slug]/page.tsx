import { Suspense } from "react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/site/SiteHeader";
import { StoreBody, storeMeta } from "@/components/site/pages";
import { Scene } from "@/components/ui/Scene";
import { cleanSlug } from "@/lib/directory";
import { isLocale } from "@/lib/routing";
import { MAX_QUERY } from "@/lib/search";

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

export async function generateMetadata({ params }: PageProps<"/[locale]/site/stores/[slug]">): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale)) return {};
  const t = await getTranslations({ locale, namespace: "site" });
  const meta = await storeMeta(locale, slug);
  return meta ? { title: `${meta.title} — ${t("title")}`, description: meta.description } : { title: t("title") };
}

// The slug is only known at request time (no generateStaticParams), so even
// params are read inside Suspense, like the admin store page.
export default function StorePage(props: PageProps<"/[locale]/site/stores/[slug]">) {
  return (
    <main className="relative isolate flex-1 overflow-hidden">
      <Scene />
      <Suspense fallback={null}>
        <Body {...props} />
      </Suspense>
    </main>
  );
}

async function Body({ params, searchParams }: PageProps<"/[locale]/site/stores/[slug]">) {
  const [{ locale, slug }, sp] = await Promise.all([params, searchParams]);
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const clean = cleanSlug(slug);
  return (
    <>
      <SiteHeader locale={locale} path={clean ? `/stores/${clean}` : "/stores"} active="stores" />
      {/* A malformed slug is looked up as "" and shows the same not-found panel. */}
      <StoreBody locale={locale} slug={clean ?? ""} q={(one(sp.q) ?? "").slice(0, MAX_QUERY)} />
    </>
  );
}
