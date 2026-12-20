// Admin "Ekranlar" (Stage 5 A; F34, F35): the screens of the mall, whether each is
// online, and pairing a device with a one-time code.
import { getTranslations } from "next-intl/server";
import { PageHead, session } from "@/components/admin/pages";
import { CodeToggle } from "@/components/promotions/PromoCodeForms";
import { pickText } from "@/lib/catalog";
import { canScreens } from "@/lib/permissions";
import { HTML_LANG, screenOrigin, type Locale } from "@/lib/routing";
import type { ScreenState } from "@/lib/screens";
import { qrZones } from "@/server/qr";
import { setScreenActiveAction } from "@/server/screen-actions";
import { listScreens } from "@/server/screens";
import { ScreensTabs } from "./admin-ads";
import { PairingCode, RevokeButton, ScreenForm, type ZoneOption } from "./ScreenForms";

const TONE: Record<ScreenState, string> = {
  online: "bg-mint/15 text-ink",
  offline: "bg-coral/10 text-coral-ink",
  unpaired: "bg-sun/20 text-ink",
  off: "bg-ink/8 text-ink-2",
};


export async function AdminScreensBody({ locale }: { locale: Locale }) {
  const { actor, access } = await session(locale);
  const t = await getTranslations("screens");
  const c = await getTranslations("catalog");
  const list = await listScreens(actor);
  if (!list) return <p className="mx-auto max-w-6xl px-6 py-10">{c("errors.forbidden")}</p>;
  const devices = canScreens(access, "devices");
  const zones: ZoneOption[] = (await qrZones()).map((z) => ({
    key: z.key,
    text: `${z.label ? pickText(z.label, locale) : t(`zoneType.${z.type}`)} · ${pickText(z.floorName, locale)}`,
  }));
  const zoneName = new Map(zones.map((z) => [z.key, z.text]));
  const time = new Intl.DateTimeFormat(HTML_LANG[locale], { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Tashkent" });
  const online = list.filter((s) => s.state === "online").length;
  return (
    <section className="mx-auto max-w-6xl px-6 py-10">
      <ScreensTabs locale={locale} active="screens" />
      <PageHead title={t("title")} action={<span className="text-sm text-ink-2 tabular-nums">{t("summary", { online, total: list.length })}</span>} />
      <p className="mt-2 max-w-3xl text-sm text-ink-2">{t("intro", { url: screenOrigin(process.env.SCREEN_ORIGIN, process.env.ADMIN_ORIGIN) })}</p>
      {devices && (
        <div className="mt-6 rounded-[12px] border border-line bg-surface p-5">
          <h2 className="mb-3 text-lg font-bold">{t("new")}</h2>
          <ScreenForm zones={zones} />
        </div>
      )}
      {list.length === 0 ? (
        <p className="mt-6 rounded-[10px] border border-line bg-surface p-6 text-ink-2">{t("empty")}</p>
      ) : (
        <ul className="mt-6 grid gap-3">
          {list.map((s) => (
            <li key={s.id} className="rounded-[12px] border border-line bg-surface p-4" data-screen={s.id}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold">
                    {s.name}
                    <span className={`ml-2 rounded-full px-2.5 py-0.5 text-xs font-bold ${TONE[s.state]}`}>{t(`state.${s.state}`)}</span>
                  </p>
                  <p className="mt-0.5 text-sm text-ink-2">
                    {t(`kind.${s.kind}`)} · {t(`orientation.${s.orientation}`)}
                    {s.zoneKey && ` · ${zoneName.get(s.zoneKey) ?? t("zoneGone")}`}
                    {" · "}
                    {s.lastSeenAt ? t("lastSeen", { at: time.format(s.lastSeenAt) }) : t("neverSeen")}
                    {s.devices > 0 && ` · ${t("devices", { n: s.devices })}`}
                    {` · ${s.playlistName ? t("playlist", { name: s.playlistName }) : t("noPlaylist")}`}
                  </p>
                </div>
                {devices && (
                  <div className="flex flex-wrap items-center gap-2">
                    {s.active && <PairingCode id={s.id} />}
                    {s.devices > 0 && <RevokeButton id={s.id} />}
                    <CodeToggle id={s.id} active={s.active} toggle={setScreenActiveAction} />
                  </div>
                )}
              </div>
              {devices && (
                <details className="mt-3">
                  <summary className="cursor-pointer text-sm text-ink-2">{t("edit")}</summary>
                  <div className="mt-3">
                    <ScreenForm id={s.id} zones={zones} initial={{ name: s.name, kind: s.kind, orientation: s.orientation, zoneKey: s.zoneKey ?? "" }} />
                  </div>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
