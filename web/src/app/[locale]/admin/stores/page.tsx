import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminFrame, StoresListBody } from "@/components/admin/pages";
import { isLocale } from "@/lib/routing";

export default async function AdminStores({ params }: PageProps<"/[locale]/admin/stores">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return (
    <AdminFrame locale={locale} active="stores">
      <StoresListBody locale={locale} />
    </AdminFrame>
  );
}
