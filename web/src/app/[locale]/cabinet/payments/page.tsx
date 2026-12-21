import { Suspense } from "react";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { CabinetFrame } from "@/components/cabinet/pages";
import { CabinetPaymentsBody } from "@/components/payments/pages";
import { isLocale } from "@/lib/routing";

// "?p=<payment id>": the provider sent the store owner back after a test payment.
export default function CabinetPayments(props: PageProps<"/[locale]/cabinet/payments">) {
  return (
    <Suspense fallback={null}>
      <Page {...props} />
    </Suspense>
  );
}

async function Page({ params, searchParams }: PageProps<"/[locale]/cabinet/payments">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const sp = await searchParams;
  return (
    <CabinetFrame locale={locale} active="payments">
      <CabinetPaymentsBody locale={locale} returned={typeof sp.p === "string" ? sp.p : undefined} />
    </CabinetFrame>
  );
}
