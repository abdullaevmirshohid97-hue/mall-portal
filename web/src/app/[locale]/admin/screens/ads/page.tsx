import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminFrame } from "@/components/admin/pages";
import { AdminAdsBody } from "@/components/screens/admin-ads";
import { isLocale } from "@/lib/routing";

export default async function AdminAds({ params }: PageProps<"/[locale]/admin/screens/ads">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return (
    <AdminFrame locale={locale} active="screens">
      <AdminAdsBody locale={locale} />
    </AdminFrame>
  );
}
