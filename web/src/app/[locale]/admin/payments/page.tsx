import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminFrame } from "@/components/admin/pages";
import { AdminPaymentsBody } from "@/components/payments/pages";
import { isLocale } from "@/lib/routing";

export default async function AdminPayments({ params }: PageProps<"/[locale]/admin/payments">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return (
    <AdminFrame locale={locale} active="payments">
      <AdminPaymentsBody locale={locale} />
    </AdminFrame>
  );
}
