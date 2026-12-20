import { Suspense } from "react";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminFrame, StoreEditBody } from "@/components/admin/pages";
import { isLocale } from "@/lib/routing";

// The id is only known at request time, so the whole page streams inside Suspense.
export default function AdminStoreEdit(props: PageProps<"/[locale]/admin/stores/[id]">) {
  return (
    <Suspense fallback={null}>
      <Page {...props} />
    </Suspense>
  );
}

async function Page({ params, searchParams }: PageProps<"/[locale]/admin/stores/[id]">) {
  const { locale, id } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const { created } = await searchParams;
  return (
    <AdminFrame locale={locale} active="stores">
      <StoreEditBody locale={locale} id={id} created={created === "1"} />
    </AdminFrame>
  );
}
