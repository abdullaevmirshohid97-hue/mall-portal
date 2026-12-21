import { Suspense } from "react";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { CabinetFrame } from "@/components/cabinet/pages";
import { TillBody } from "@/components/till/pages";
import { isLocale } from "@/lib/routing";

// The till (Stage 13): sell at the counter and take returns by receipt number.
export default function CabinetSales(props: PageProps<"/[locale]/cabinet/sales">) {
  return (
    <Suspense fallback={null}>
      <Page {...props} />
    </Suspense>
  );
}

async function Page({ params }: PageProps<"/[locale]/cabinet/sales">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return (
    <CabinetFrame locale={locale} active="sales">
      <TillBody locale={locale} />
    </CabinetFrame>
  );
}
