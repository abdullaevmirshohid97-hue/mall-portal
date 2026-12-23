import { Suspense } from "react";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { CabinetFrame } from "@/components/cabinet/pages";
import { CustomersBody } from "@/components/reports/pages";
import { isLocale } from "@/lib/routing";

export default function Report(props: PageProps<"/[locale]/cabinet/customers">) {
  return (
    <Suspense fallback={null}>
      <Page {...props} />
    </Suspense>
  );
}

async function Page({ params }: PageProps<"/[locale]/cabinet/customers">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return (
    <CabinetFrame locale={locale} active="customers">
      <CustomersBody locale={locale} />
    </CabinetFrame>
  );
}
