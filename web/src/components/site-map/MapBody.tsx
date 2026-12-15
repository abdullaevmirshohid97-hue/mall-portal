// Server part of the public map page: reads the published map (RLS: published
// only) and hands it to the client viewer.
import { getTranslations } from "next-intl/server";
import type { Locale } from "@/lib/routing";
import { botUsername } from "@/lib/telegram";
import { getPublicMap } from "@/server/public-map";
import { PublicMap } from "./PublicMap";

export async function MapBody({ locale, initial }: { locale: Locale; initial: { store?: string; floor?: string; category?: string; from?: string; lift?: string } }) {
  const t = await getTranslations("site.mapPage");
  const map = await getPublicMap();
  return (
    <div className="px-3 pt-3 pb-3 sm:px-10 sm:pt-5 sm:pb-6">
      {map && map.doc.floors.length > 0 ? (
        <PublicMap locale={locale} doc={map.doc} stores={map.stores} categories={map.categories} initial={initial} bot={botUsername(process.env.TELEGRAM_BOT_USERNAME)} />
      ) : (
        <p className="glass mx-auto mt-10 max-w-xl rounded-[24px] p-8 text-center text-ink-2">{t("empty")}</p>
      )}
    </div>
  );
}
