import { Suspense } from "react";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminFrame } from "@/components/admin/pages";
import { AdminAuditBody } from "@/components/audit/admin";
import { parseAuditFilter } from "@/lib/audit";
import { isLocale } from "@/lib/routing";

// Filters and the page cursor are only known at request time.
export default function AdminAudit(props: PageProps<"/[locale]/admin/audit">) {
  return (
    <Suspense fallback={null}>
      <Page {...props} />
    </Suspense>
  );
}

async function Page({ params, searchParams }: PageProps<"/[locale]/admin/audit">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const sp = await searchParams;
  return (
    <AdminFrame locale={locale} active="audit">
      <AdminAuditBody locale={locale} filter={parseAuditFilter(sp)} verify={sp.verify === "1"} />
    </AdminFrame>
  );
}
