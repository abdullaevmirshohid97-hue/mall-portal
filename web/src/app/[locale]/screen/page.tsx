import { Suspense } from "react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { DeviceGuard, PairForm } from "@/components/screens/DeviceParts";
import { KioskFlow } from "@/components/screens/KioskFlow";
import { ScreenPlayer } from "@/components/screens/Player";
import { kioskStart } from "@/lib/kiosk";
import { isLocale, siteOrigin, type Locale } from "@/lib/routing";
import { botUsername } from "@/lib/telegram";
import { SCREEN_COOKIE } from "@/lib/screens";
import { deviceFeed } from "@/server/ads";
import { getPublicMap } from "@/server/public-map";
import { screenForToken } from "@/server/screens";

// ekran.[domen] (Stage 5 A): a device, not a person. Unpaired: the code form.
// Paired: the playlist player (Stage 5 B); a kiosk adds "Qayerga borasiz?" ->
// store -> route -> QR on top of it (Stage 5 C).
export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function ScreenPage(props: PageProps<"/[locale]/screen">) {
  return (
    <main className="relative isolate grid min-h-dvh flex-1 place-items-center bg-[#0f1115] p-8 text-center text-white select-none">
      <DeviceGuard />
      <Suspense fallback={null}>
        <Body {...props} />
      </Suspense>
    </main>
  );
}

async function Body({ params }: PageProps<"/[locale]/screen">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("screens.device");
  const token = (await cookies()).get(SCREEN_COOKIE)?.value;
  await connection(); // the token check reads the clock: request time only
  const screen = await screenForToken(token);
  if (!screen) return <Unpaired locale={locale} title={t("title")} lead={t("lead")} />;
  const feed = await deviceFeed(screen, locale);
  const player = (
    <ScreenPlayer locale={locale} initial={feed}>
      <div className="grid gap-3" data-screen={screen.id}>
        <p className="text-sm font-semibold tracking-[0.3em] text-white/50 uppercase">POYTAXT</p>
        <h1 className="text-4xl font-bold">{screen.name}</h1>
        <p className="text-white/70">{t("paired", { kind: t(`kind.${screen.kind}`) })}</p>
        <p className="text-sm text-white/50">{t("waiting")}</p>
      </div>
    </ScreenPlayer>
  );
  if (screen.kind !== "kiosk") return player;
  // The map goes into the page, so the kiosk can search and route offline too.
  const map = await getPublicMap();
  return (
    <KioskFlow
      locale={locale}
      map={map && map.doc.floors.length ? { doc: map.doc, stores: map.stores, categories: map.categories } : null}
      start={map ? kioskStart(map.doc, screen.zoneKey) : null}
      siteOrigin={siteOrigin(process.env.SITE_ORIGIN, process.env.ADMIN_ORIGIN)}
      bot={botUsername(process.env.TELEGRAM_BOT_USERNAME)}
      screenId={screen.id}
      sleep={feed.sleep}
    >
      {player}
    </KioskFlow>
  );
}

function Unpaired({ locale, title, lead }: { locale: Locale; title: string; lead: string }) {
  return (
    <div className="grid w-full max-w-md justify-items-center gap-6">
      <p className="text-sm font-semibold tracking-[0.3em] text-white/50 uppercase">POYTAXT</p>
      <h1 className="text-3xl font-bold">{title}</h1>
      <p className="text-white/70">{lead}</p>
      <PairForm locale={locale} />
    </div>
  );
}
