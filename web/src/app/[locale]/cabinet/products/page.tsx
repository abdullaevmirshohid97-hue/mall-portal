import { Suspense } from "react";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { CabinetFrame, ProductsBody } from "@/components/cabinet/pages";
import { isLocale, type Locale } from "@/lib/routing";

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

export default async function CabinetProducts({ params, searchParams }: PageProps<"/[locale]/cabinet/products">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return (
    <CabinetFrame locale={locale} active="products">
      {/* ?q, ?new, ?edit are request-time data: read them inside Suspense. */}
      <Suspense fallback={null}>
        <Body locale={locale} searchParams={searchParams} />
      </Suspense>
    </CabinetFrame>
  );
}

async function Body({ locale, searchParams }: { locale: Locale; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  return <ProductsBody locale={locale} query={{ q: one(sp.q), status: one(sp.status), new: one(sp.new), edit: one(sp.edit), created: one(sp.created), blocked: one(sp.blocked) }} />;
}
