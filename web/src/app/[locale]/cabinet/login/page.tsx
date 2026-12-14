import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { StaffLoginPage } from "@/components/staff/pages";
import { isLocale } from "@/lib/routing";

export default async function CabinetLogin({ params }: PageProps<"/[locale]/cabinet/login">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return <StaffLoginPage area="cabinet" locale={locale} />;
}
