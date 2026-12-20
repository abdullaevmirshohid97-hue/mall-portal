import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminFrame } from "@/components/admin/pages";
import { AdminQrBody } from "@/components/qr/pages";
import { isLocale } from "@/lib/routing";

export default async function AdminQr({ params }: PageProps<"/[locale]/admin/qr">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return (
    <AdminFrame locale={locale} active="qr">
      <AdminQrBody locale={locale} />
    </AdminFrame>
  );
}
