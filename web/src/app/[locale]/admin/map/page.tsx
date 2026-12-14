import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminFrame } from "@/components/admin/pages";
import { MapEditorBody } from "@/components/admin/map-pages";
import { isLocale } from "@/lib/routing";

export default async function AdminMap({ params }: PageProps<"/[locale]/admin/map">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return (
    <AdminFrame locale={locale} active="map">
      <MapEditorBody locale={locale} />
    </AdminFrame>
  );
}
