import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminFrame, CategoriesBody } from "@/components/admin/pages";
import { isLocale } from "@/lib/routing";

export default async function AdminCategories({ params }: PageProps<"/[locale]/admin/categories">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return (
    <AdminFrame locale={locale} active="categories">
      <CategoriesBody locale={locale} />
    </AdminFrame>
  );
}
