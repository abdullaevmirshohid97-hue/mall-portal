import { Suspense } from "react";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { CabinetFrame } from "@/components/cabinet/pages";
import { CabinetStockBody } from "@/components/stock/pages";
import { isLocale } from "@/lib/routing";
import type { StockFilter } from "@/server/stock";

// ?q=words, ?f=low|out, ?v=<variant id>, ?code=<scanned barcode or SKU>.
export default function CabinetStock(props: PageProps<"/[locale]/cabinet/stock">) {
  return (
    <Suspense fallback={null}>
      <Page {...props} />
    </Suspense>
  );
}

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

async function Page({ params, searchParams }: PageProps<"/[locale]/cabinet/stock">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const sp = await searchParams;
  const f = one(sp.f);
  const filter: StockFilter = f === "low" || f === "out" ? f : "all";
  return (
    <CabinetFrame locale={locale} active="stock">
      <CabinetStockBody locale={locale} q={(one(sp.q) ?? "").slice(0, 80)} filter={filter} selected={one(sp.v)} code={one(sp.code)?.slice(0, 40)} />
    </CabinetFrame>
  );
}
