import { Suspense } from "react";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { CabinetFrame } from "@/components/cabinet/pages";
import { CabinetOrdersBody } from "@/components/orders/pages";
import { isLocale } from "@/lib/routing";

// ?f=done shows picked-up and cancelled orders.
export default function CabinetOrders(props: PageProps<"/[locale]/cabinet/orders">) {
  return (
    <Suspense fallback={null}>
      <Page {...props} />
    </Suspense>
  );
}

async function Page({ params, searchParams }: PageProps<"/[locale]/cabinet/orders">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const sp = await searchParams;
  return (
    <CabinetFrame locale={locale} active="orders">
      <CabinetOrdersBody locale={locale} filter={sp.f === "done" ? "done" : "open"} />
    </CabinetFrame>
  );
}
