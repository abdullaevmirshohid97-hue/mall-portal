import { Suspense } from "react";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminFrame } from "@/components/admin/pages";
import { AdminAnalyticsBody } from "@/components/analytics/admin";
import { isLocale } from "@/lib/routing";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

// ?days=7|30|90 and ?by=day|week|month are only known at request time.
export default function AdminAnalytics(props: PageProps<"/[locale]/admin/analytics">) {
  return (
    <Suspense fallback={null}>
      <Page {...props} />
    </Suspense>
  );
}

async function Page({ params, searchParams }: PageProps<"/[locale]/admin/analytics">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const sp = await searchParams;
  return (
    <AdminFrame locale={locale} active="analytics">
      <AdminAnalyticsBody locale={locale} days={one(sp.days)} group={one(sp.by)} />
    </AdminFrame>
  );
}
