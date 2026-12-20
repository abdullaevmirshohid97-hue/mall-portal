import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { CabinetFrame } from "@/components/cabinet/pages";
import { CabinetPromotionsBody } from "@/components/promotions/pages";
import { isLocale } from "@/lib/routing";

export default async function CabinetPromotions({ params }: PageProps<"/[locale]/cabinet/promotions">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return (
    <CabinetFrame locale={locale} active="promotions">
      <CabinetPromotionsBody locale={locale} />
    </CabinetFrame>
  );
}
