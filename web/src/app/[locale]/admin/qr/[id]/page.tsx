import { Suspense } from "react";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminFrame } from "@/components/admin/pages";
import { AdminQrPointBody } from "@/components/qr/pages";
import { isLocale } from "@/lib/routing";

export default function AdminQrPoint(props: PageProps<"/[locale]/admin/qr/[id]">) {
  return (
    <Suspense fallback={null}>
      <Page {...props} />
    </Suspense>
  );
}

async function Page({ params }: PageProps<"/[locale]/admin/qr/[id]">) {
  const { locale, id } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return (
    <AdminFrame locale={locale} active="qr">
      <AdminQrPointBody locale={locale} id={id} />
    </AdminFrame>
  );
}
