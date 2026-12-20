import { Suspense } from "react";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { StaffLoginPage } from "@/components/staff/pages";
import { isLocale } from "@/lib/routing";

// ?invited=1 (after accepting an invitation) is only known at request time.
export default function AdminLogin(props: PageProps<"/[locale]/admin/login">) {
  return (
    <Suspense fallback={null}>
      <Page {...props} />
    </Suspense>
  );
}

async function Page({ params, searchParams }: PageProps<"/[locale]/admin/login">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const { invited } = await searchParams;
  return <StaffLoginPage area="admin" locale={locale} invited={invited === "1"} />;
}
