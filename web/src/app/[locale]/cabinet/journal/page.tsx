import { Suspense } from "react";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { CabinetFrame } from "@/components/cabinet/pages";
import { JournalBody } from "@/components/reports/pages";
import { isLocale } from "@/lib/routing";

export default function Report(props: PageProps<"/[locale]/cabinet/journal">) {
  return (
    <Suspense fallback={null}>
      <Page {...props} />
    </Suspense>
  );
}

async function Page({ params, searchParams }: PageProps<"/[locale]/cabinet/journal">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return (
    <CabinetFrame locale={locale} active="journal">
      <JournalBody locale={locale} search={await searchParams} />
    </CabinetFrame>
  );
}
