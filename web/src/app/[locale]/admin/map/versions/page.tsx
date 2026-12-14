import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminFrame } from "@/components/admin/pages";
import { MapVersionsBody } from "@/components/admin/map-pages";
import { isLocale } from "@/lib/routing";

export default async function AdminMapVersions({ params }: PageProps<"/[locale]/admin/map/versions">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return (
    <AdminFrame locale={locale} active="map">
      <MapVersionsBody locale={locale} />
    </AdminFrame>
  );
}
