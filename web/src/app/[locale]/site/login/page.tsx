import { Suspense } from "react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/site/SiteHeader";
import { LoginBody } from "@/components/shop/pages";
import { Scene } from "@/components/ui/Scene";
import { isLocale } from "@/lib/routing";

// Private to the customer: never indexed (Stage 10).
export async function generateMetadata({ params }: PageProps<"/[locale]/site/login">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = await getTranslations({ locale, namespace: "shop" });
  return { title: t("loginTitle"), robots: { index: false, follow: false } };
}

export default function Page(props: PageProps<"/[locale]/site/login">) {
  return (
    <main className="relative isolate flex-1 overflow-hidden">
      <Scene />
      <Suspense fallback={null}>
        <Body {...props} />
      </Suspense>
    </main>
  );
}

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v.slice(0, 200) : undefined);

async function Body({ params, searchParams }: PageProps<"/[locale]/site/login">) {
  const [p, sp] = await Promise.all([params, searchParams]);
  if (!isLocale(p.locale)) notFound();
  const locale = p.locale;
  setRequestLocale(locale);
  return (
    <>
      <SiteHeader locale={locale} path="/login" />
      <LoginBody locale={locale} next={one(sp.next)} />
    </>
  );
}
