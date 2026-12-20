import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { CabinetFrame } from "@/components/cabinet/pages";
import { CabinetCodesBody } from "@/components/promotions/code-pages";
import { isLocale } from "@/lib/routing";

export default async function CabinetPromoCodes({ params }: PageProps<"/[locale]/cabinet/promo-codes">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return (
    <CabinetFrame locale={locale} active="promoCodes">
      <CabinetCodesBody locale={locale} />
    </CabinetFrame>
  );
}
