import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminFrame } from "@/components/admin/pages";
import { StaffBody } from "@/components/admin/staff-pages";
import { isLocale } from "@/lib/routing";

export default async function AdminStaff({ params }: PageProps<"/[locale]/admin/staff">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return (
    <AdminFrame locale={locale} active="staff">
      <StaffBody locale={locale} />
    </AdminFrame>
  );
}
