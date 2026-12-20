import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminFrame } from "@/components/admin/pages";
import { AdminScreensBody } from "@/components/screens/admin";
import { isLocale } from "@/lib/routing";

export default async function AdminScreens({ params }: PageProps<"/[locale]/admin/screens">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return (
    <AdminFrame locale={locale} active="screens">
      <AdminScreensBody locale={locale} />
    </AdminFrame>
  );
}
