import { Suspense } from "react";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminFrame } from "@/components/admin/pages";
import { AdminPromotionEditBody } from "@/components/promotions/pages";
import { isLocale } from "@/lib/routing";

export default function AdminPromotion(props: PageProps<"/[locale]/admin/promotions/[id]">) {
  return (
    <Suspense fallback={null}>
      <Page {...props} />
    </Suspense>
  );
}

async function Page({ params, searchParams }: PageProps<"/[locale]/admin/promotions/[id]">) {
  const { locale, id } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const { created } = await searchParams;
  return (
    <AdminFrame locale={locale} active="promotions">
      <AdminPromotionEditBody locale={locale} id={id} created={created === "1"} />
    </AdminFrame>
  );
}
