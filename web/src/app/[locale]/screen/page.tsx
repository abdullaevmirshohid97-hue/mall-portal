import { Suspense } from "react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Heartbeat, PairForm } from "@/components/screens/DeviceParts";
import { isLocale, type Locale } from "@/lib/routing";
import { SCREEN_COOKIE } from "@/lib/screens";
import { screenForToken } from "@/server/screens";

// ekran.[domen] (Stage 5 A): a device, not a person. Unpaired: the code form.
// Paired: the screen (ads and the kiosk come in Stage 5 B and C).
export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function ScreenPage(props: PageProps<"/[locale]/screen">) {
  return (
    <main className="relative isolate grid min-h-dvh flex-1 place-items-center bg-[#0f1115] p-8 text-center text-white">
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
  return (
    <div className="grid gap-3" data-screen={screen.id}>
      <Heartbeat />
      <p className="text-sm font-semibold tracking-[0.3em] text-white/50 uppercase">POYTAXT</p>
      <h1 className="text-4xl font-bold">{screen.name}</h1>
      <p className="text-white/70">{t("paired", { kind: t(`kind.${screen.kind}`) })}</p>
      <p className="text-sm text-white/50">{t("waiting")}</p>
    </div>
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
