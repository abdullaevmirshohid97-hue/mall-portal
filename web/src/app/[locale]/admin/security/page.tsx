import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { StaffSecurityPage } from "@/components/staff/pages";
import { isLocale } from "@/lib/routing";

export default async function AdminSecurity({ params }: PageProps<"/[locale]/admin/security">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return <StaffSecurityPage area="admin" locale={locale} />;
}
