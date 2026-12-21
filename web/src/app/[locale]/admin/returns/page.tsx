import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminFrame } from "@/components/admin/pages";
import { AdminReturnsBody } from "@/components/returns/pages";
import { isLocale } from "@/lib/routing";

export default async function AdminReturns({ params }: PageProps<"/[locale]/admin/returns">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return (
    <AdminFrame locale={locale} active="returns">
      <AdminReturnsBody locale={locale} />
    </AdminFrame>
  );
}
