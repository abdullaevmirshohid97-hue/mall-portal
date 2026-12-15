import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminFrame, ReviewQueueBody } from "@/components/admin/pages";
import { isLocale } from "@/lib/routing";

export default async function AdminModeration({ params }: PageProps<"/[locale]/admin/moderation">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return (
    <AdminFrame locale={locale} active="moderation">
      <ReviewQueueBody locale={locale} />
    </AdminFrame>
  );
}
