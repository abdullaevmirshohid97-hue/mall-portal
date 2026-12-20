import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminFrame } from "@/components/admin/pages";
import { AdminCodesBody } from "@/components/promotions/code-pages";
import { isLocale } from "@/lib/routing";

export default async function AdminPromoCodes({ params }: PageProps<"/[locale]/admin/promo-codes">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return (
    <AdminFrame locale={locale} active="promoCodes">
      <AdminCodesBody locale={locale} />
    </AdminFrame>
  );
}
