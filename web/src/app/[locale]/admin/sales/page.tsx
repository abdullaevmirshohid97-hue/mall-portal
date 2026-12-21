import { Suspense } from "react";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminFrame } from "@/components/admin/pages";
import { MallSalesBody } from "@/components/reports/pages";
import { isLocale } from "@/lib/routing";

export default function Report(props: PageProps<"/[locale]/admin/sales">) {
  return (
    <Suspense fallback={null}>
      <Page {...props} />
    </Suspense>
  );
}

async function Page({ params, searchParams }: PageProps<"/[locale]/admin/sales">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return (
    <AdminFrame locale={locale} active="mallSales">
      <MallSalesBody locale={locale} search={await searchParams} />
    </AdminFrame>
  );
}
