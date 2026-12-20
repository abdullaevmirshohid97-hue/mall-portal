import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminFrame } from "@/components/admin/pages";
import { AdminPlaylistsBody } from "@/components/screens/admin-ads";
import { isLocale } from "@/lib/routing";

export default async function AdminPlaylists({ params }: PageProps<"/[locale]/admin/screens/playlists">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return (
    <AdminFrame locale={locale} active="screens">
      <AdminPlaylistsBody locale={locale} />
    </AdminFrame>
  );
}
