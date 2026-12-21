import { Suspense } from "react";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { CabinetFrame } from "@/components/cabinet/pages";
import { StaffBody } from "@/components/till/pages";
import { isLocale } from "@/lib/routing";

// Store staff, roles and the monthly pay report (Stage 13). ?m=YYYY-MM picks the month.
export default function CabinetStaff(props: PageProps<"/[locale]/cabinet/staff">) {
  return (
    <Suspense fallback={null}>
      <Page {...props} />
    </Suspense>
  );
}

async function Page({ params, searchParams }: PageProps<"/[locale]/cabinet/staff">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const sp = await searchParams;
  return (
    <CabinetFrame locale={locale} active="staff">
      <StaffBody locale={locale} month={typeof sp.m === "string" ? sp.m : undefined} />
    </CabinetFrame>
  );
}
