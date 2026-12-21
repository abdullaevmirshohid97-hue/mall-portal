import { Suspense } from "react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/site/SiteHeader";
import { CartBody } from "@/components/shop/pages";
import { Scene } from "@/components/ui/Scene";
import { isLocale } from "@/lib/routing";

// Private to the customer: never indexed (Stage 10).
export async function generateMetadata({ params }: PageProps<"/[locale]/site/cart">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = await getTranslations({ locale, namespace: "shop" });
  return { title: t("cart"), robots: { index: false, follow: false } };
}

export default function Page(props: PageProps<"/[locale]/site/cart">) {
  return (
    <main className="relative isolate flex-1 overflow-hidden">
      <Scene />
      <Suspense fallback={null}>
        <Body {...props} />
      </Suspense>
    </main>
  );
}

async function Body({ params }: PageProps<"/[locale]/site/cart">) {
  const p = await params;
  if (!isLocale(p.locale)) notFound();
  const locale = p.locale;
  setRequestLocale(locale);
  return (
    <>
      <SiteHeader locale={locale} path="/cart" />
      <CartBody locale={locale} />
    </>
  );
}
