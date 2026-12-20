import { Suspense } from "react";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminFrame } from "@/components/admin/pages";
import { AdminPlaylistBody } from "@/components/screens/admin-ads";
import { isLocale } from "@/lib/routing";

export default function AdminPlaylist(props: PageProps<"/[locale]/admin/screens/playlists/[id]">) {
  return (
    <Suspense fallback={null}>
      <Page {...props} />
    </Suspense>
  );
}

async function Page({ params }: PageProps<"/[locale]/admin/screens/playlists/[id]">) {
  const { locale, id } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return (
    <AdminFrame locale={locale} active="screens">
      <AdminPlaylistBody locale={locale} id={id} />
    </AdminFrame>
  );
}
