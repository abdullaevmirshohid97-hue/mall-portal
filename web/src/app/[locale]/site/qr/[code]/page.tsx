import { Suspense } from "react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/site/SiteHeader";
import { Scene } from "@/components/ui/Scene";
import { pickText } from "@/lib/catalog";
import { isLocale } from "@/lib/routing";
import { botUsername } from "@/lib/telegram";
import { resolveQr } from "@/server/qr";

// A "choice" sticker (F19): one QR, the visitor picks the site map or the bot.
// The buttons go back through /q/<code>?to=..., which counts the scan.

export async function generateMetadata({ params }: PageProps<"/[locale]/site/qr/[code]">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const s = await getTranslations({ locale, namespace: "site" });
  return { title: s("title"), robots: { index: false } };
}

export default function QrChoicePage(props: PageProps<"/[locale]/site/qr/[code]">) {
  return (
    <main className="relative isolate flex-1 overflow-hidden">
      <Scene />
      <Suspense fallback={null}>
        <Body {...props} />
      </Suspense>
    </main>
  );
}

async function Body({ params }: PageProps<"/[locale]/site/qr/[code]">) {
  const { locale, code } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("qr");
  const point = await resolveQr(code);
  const bot = botUsername(process.env.TELEGRAM_BOT_USERNAME);
  const label = point ? pickText(point.label, locale) : "";
  return (
    <>
      <SiteHeader locale={locale} path={`/qr/${code}`} active="map" />
      <section className="relative z-10 mx-auto grid max-w-md gap-5 px-6 pt-12 pb-16 text-center">
        {point ? (
          <>
            <p className="text-sm font-semibold uppercase tracking-wider text-ink-3">{t("choice.here")}</p>
            <h1 className="text-3xl font-bold tracking-tight">{label}</h1>
            <p className="text-ink-2">{t("choice.lead")}</p>
            <a href={`/${locale}/q/${point.code}?to=site`} className="btn btn-primary w-full text-base">
              {t("choice.site")}
            </a>
            {bot && (
              <a href={`/${locale}/q/${point.code}?to=bot`} className="btn glass w-full text-base">
                {t("choice.bot")}
              </a>
            )}
          </>
        ) : (
          <>
            <h1 className="text-2xl font-bold">{t("choice.gone")}</h1>
            <a href={`/${locale}/map`} className="btn btn-primary w-full text-base">
              {t("choice.site")}
            </a>
          </>
        )}
      </section>
    </>
  );
}
