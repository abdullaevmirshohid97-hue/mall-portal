import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminFrame, StoreNewBody } from "@/components/admin/pages";
import { isLocale } from "@/lib/routing";

export default async function AdminStoreNew({ params }: PageProps<"/[locale]/admin/stores/new">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return (
    <AdminFrame locale={locale} active="stores">
      <StoreNewBody locale={locale} />
    </AdminFrame>
  );
}
