import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { StaffSecurityPage } from "@/components/staff/pages";
import { isLocale } from "@/lib/routing";

export default async function CabinetSecurity({ params }: PageProps<"/[locale]/cabinet/security">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return <StaffSecurityPage area="cabinet" locale={locale} />;
}
