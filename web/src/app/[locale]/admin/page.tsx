import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { StaffHomePage } from "@/components/staff/pages";
import { isLocale } from "@/lib/routing";

export default async function AdminHome({ params }: PageProps<"/[locale]/admin">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return <StaffHomePage area="admin" locale={locale} />;
}
