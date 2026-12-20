import { Suspense } from "react";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminFrame } from "@/components/admin/pages";
import { AdminPromotionsBody } from "@/components/promotions/pages";
import { isLocale, type Locale } from "@/lib/routing";

export default async function AdminPromotions({ params, searchParams }: PageProps<"/[locale]/admin/promotions">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return (
    <AdminFrame locale={locale} active="promotions">
      <Suspense fallback={null}>
        <Body locale={locale} searchParams={searchParams} />
      </Suspense>
    </AdminFrame>
  );
}

async function Body({ locale, searchParams }: { locale: Locale; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { tab } = await searchParams;
  return <AdminPromotionsBody locale={locale} tab={typeof tab === "string" ? tab : undefined} />;
}
