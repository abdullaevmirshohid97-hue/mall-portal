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
import { alternates, MALL_NAME } from "@/lib/seo";
import { publicOrigin } from "@/server/seo";

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

export async function generateMetadata({ params }: PageProps<"/[locale]/site/stores/[slug]">): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale)) return {};
  const t = await getTranslations({ locale, namespace: "site" });
  const meta = await storeMeta(locale, slug);
  if (!meta) return { title: t("title") };
  // Absolute links (Stage 7 C, F28): the canonical page, its three languages, the share card.
  const origin = publicOrigin();
  const abs = (path: string) => `${origin}${path}`;
  const languages = Object.fromEntries(Object.entries(alternates(`/stores/${meta.slug}`)).map(([k, v]) => [k, abs(v)]));
  return {
    title: `${meta.title} — ${t("title")}`,
    description: meta.description,
    alternates: { canonical: abs(`/${locale}/stores/${meta.slug}`), languages },
    openGraph: {
      type: "website",
      siteName: MALL_NAME,
      title: meta.title,
      description: meta.description,
      url: abs(`/${locale}/stores/${meta.slug}`),
      ...(meta.logoUrl ? { images: [{ url: meta.logoUrl.startsWith("http") ? meta.logoUrl : abs(meta.logoUrl) }] } : {}),
    },
  };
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
