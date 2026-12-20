import { Suspense } from "react";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { CabinetFrame } from "@/components/cabinet/pages";
import { CabinetPromotionEditBody } from "@/components/promotions/pages";
import { isLocale } from "@/lib/routing";

// The id ("new" or a promotion) is only known at request time: stream the page.
export default function CabinetPromotion(props: PageProps<"/[locale]/cabinet/promotions/[id]">) {
  return (
    <Suspense fallback={null}>
      <Page {...props} />
    </Suspense>
  );
}

async function Page({ params, searchParams }: PageProps<"/[locale]/cabinet/promotions/[id]">) {
  const { locale, id } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const { created } = await searchParams;
  return (
    <CabinetFrame locale={locale} active="promotions">
      <CabinetPromotionEditBody locale={locale} id={id} created={created === "1"} />
    </CabinetFrame>
  );
}
