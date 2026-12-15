import { Suspense } from "react";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminFrame } from "@/components/admin/pages";
import { RoleEditBody } from "@/components/admin/staff-pages";
import { isLocale } from "@/lib/routing";

// The id is only known at request time, so the whole page streams inside Suspense.
export default function AdminRoleEdit(props: PageProps<"/[locale]/admin/staff/roles/[id]">) {
  return (
    <Suspense fallback={null}>
      <Page {...props} />
    </Suspense>
  );
}

async function Page({ params, searchParams }: PageProps<"/[locale]/admin/staff/roles/[id]">) {
  const { locale, id } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const created = (await searchParams).created === "1";
  return (
    <AdminFrame locale={locale} active="staff">
      <RoleEditBody locale={locale} id={id} created={created} />
    </AdminFrame>
  );
}
