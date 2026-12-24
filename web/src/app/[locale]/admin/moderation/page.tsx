import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminFrame, ReviewQueueBody } from "@/components/admin/pages";
import { CampaignQueueSection } from "@/components/campaigns/sections";
import { PromotionQueueSection } from "@/components/promotions/pages";
import { ReviewModerationSection } from "@/components/returns/pages";
import { isLocale } from "@/lib/routing";

export default async function AdminModeration({ params }: PageProps<"/[locale]/admin/moderation">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return (
    <AdminFrame locale={locale} active="moderation">
      <ReviewQueueBody locale={locale} />
      {/* Store promotions (F6) wait in the same queue page, below products and photos. */}
      <div className="mx-auto max-w-6xl px-6 pb-12">
        <PromotionQueueSection locale={locale} />
        {/* Store reviews with words (F25, Stage 12). */}
        <ReviewModerationSection locale={locale} />
        {/* Promo messages to customers (F33, 1.4.0). */}
        <CampaignQueueSection locale={locale} />
      </div>
    </AdminFrame>
  );
}
