import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { StaffLoginPage } from "@/components/staff/pages";
import { isLocale } from "@/lib/routing";

export default async function AdminLogin({ params }: PageProps<"/[locale]/admin/login">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return <StaffLoginPage area="admin" locale={locale} />;
}
