import { Suspense } from "react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { UnsubscribeForm } from "@/components/campaigns/CampaignForms";
import { SiteHeader } from "@/components/site/SiteHeader";
import { Scene } from "@/components/ui/Scene";
import { isLocale } from "@/lib/routing";

// The link in every promo message (F33). Opening it changes nothing: a button does.
export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function Page(props: PageProps<"/[locale]/site/u/[token]">) {
  return (
    <main className="relative isolate flex-1 overflow-hidden">
      <Scene />
      <Suspense fallback={null}>
        <Body {...props} />
      </Suspense>
    </main>
  );
}

async function Body({ params }: PageProps<"/[locale]/site/u/[token]">) {
  const p = await params;
  if (!isLocale(p.locale)) notFound();
  setRequestLocale(p.locale);
  const t = await getTranslations("campaigns");
  return (
    <>
      <SiteHeader locale={p.locale} path="" />
      <div className="relative z-[1] mx-auto w-full max-w-xl px-4 py-10">
        <h1 className="mb-6 text-3xl font-extrabold tracking-tight">{t("unsubscribeTitle")}</h1>
        <div className="glass rounded-[22px] p-6">
          <UnsubscribeForm token={p.token} />
        </div>
      </div>
    </>
  );
}
