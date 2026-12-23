import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { CabinetFrame } from "@/components/cabinet/pages";
import { CabinetReviewsBody } from "@/components/returns/pages";
import { isLocale } from "@/lib/routing";

export default async function CabinetReviews({ params }: PageProps<"/[locale]/cabinet/reviews">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return (
    <CabinetFrame locale={locale} active="reviews">
      <CabinetReviewsBody locale={locale} />
    </CabinetFrame>
  );
}
