import { Suspense } from "react";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminFrame, CategoryEditBody } from "@/components/admin/pages";
import { isLocale } from "@/lib/routing";

// The id is only known at request time, so the whole page streams inside Suspense.
export default function AdminCategoryEdit(props: PageProps<"/[locale]/admin/categories/[id]">) {
  return (
    <Suspense fallback={null}>
      <Page {...props} />
    </Suspense>
  );
}

async function Page({ params }: PageProps<"/[locale]/admin/categories/[id]">) {
  const { locale, id } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return (
    <AdminFrame locale={locale} active="categories">
      <CategoryEditBody locale={locale} id={id} />
    </AdminFrame>
  );
}
