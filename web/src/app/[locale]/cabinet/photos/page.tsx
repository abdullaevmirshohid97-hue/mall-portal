import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { CabinetFrame, StorePhotosBody } from "@/components/cabinet/pages";
import { isLocale } from "@/lib/routing";

export default async function CabinetPhotos({ params }: PageProps<"/[locale]/cabinet/photos">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return (
    <CabinetFrame locale={locale} active="photos">
      <StorePhotosBody locale={locale} />
    </CabinetFrame>
  );
}
