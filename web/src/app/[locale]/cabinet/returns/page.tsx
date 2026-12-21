import { Suspense } from "react";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { CabinetFrame } from "@/components/cabinet/pages";
import { CabinetReturnsBody } from "@/components/returns/pages";
import { isLocale } from "@/lib/routing";

// ?f=done shows closed returns (refunded, rejected, withdrawn).
export default function CabinetReturns(props: PageProps<"/[locale]/cabinet/returns">) {
  return (
    <Suspense fallback={null}>
      <Page {...props} />
    </Suspense>
  );
}

async function Page({ params, searchParams }: PageProps<"/[locale]/cabinet/returns">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const sp = await searchParams;
  return (
    <CabinetFrame locale={locale} active="returns">
      <CabinetReturnsBody locale={locale} filter={sp.f === "done" ? "done" : "open"} />
    </CabinetFrame>
  );
}
