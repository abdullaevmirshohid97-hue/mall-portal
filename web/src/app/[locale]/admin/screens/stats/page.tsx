import { Suspense } from "react";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminFrame } from "@/components/admin/pages";
import { AdminScreenStatsBody } from "@/components/screens/admin-stats";
import { isLocale } from "@/lib/routing";

// ?days=7|30|90 is only known at request time.
export default function AdminScreenStats(props: PageProps<"/[locale]/admin/screens/stats">) {
  return (
    <Suspense fallback={null}>
      <Page {...props} />
    </Suspense>
  );
}

async function Page({ params, searchParams }: PageProps<"/[locale]/admin/screens/stats">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const { days } = await searchParams;
  return (
    <AdminFrame locale={locale} active="screens">
      <AdminScreenStatsBody locale={locale} days={Number(Array.isArray(days) ? days[0] : days) || 7} />
    </AdminFrame>
  );
}
