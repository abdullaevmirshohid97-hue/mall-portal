// Admin "Reklamalar" and "Pleylistlar" (Stage 5 B; F34, F36): upload ads, give
// them a store and dates, build playlists and choose which screens play them.
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PageHead, session } from "@/components/admin/pages";
import { CodeToggle } from "@/components/promotions/PromoCodeForms";
import { pickText } from "@/lib/catalog";
import { canScreens } from "@/lib/permissions";
import { lastDay, tashkentDay } from "@/lib/promotions";
import { HTML_LANG, type Locale } from "@/lib/routing";
import { setAdActiveAction } from "@/server/ad-actions";
import { adStoreOptions, getPlaylist, listAds, listPlaylists, type AdRecord } from "@/server/ads";
import { AdForm, AdUpload, DeleteAdButton, DeletePlaylistButton, DuplicatePlaylistButton, PlaylistCreateForm, PlaylistEditor, PlaylistScreens, Thumb, type ScreenOption } from "./AdForms";

const PHASE_TONE: Record<AdRecord["phase"], string> = {
  running: "bg-mint/15 text-ink",
  scheduled: "bg-sky/15 text-ink",
  ended: "bg-ink/8 text-ink-2",
  off: "bg-ink/8 text-ink-2",
};

/** Ekranlar · Reklamalar · Pleylistlar. */
export async function ScreensTabs({ locale, active }: { locale: Locale; active: "screens" | "ads" | "playlists" | "stats" }) {
  const t = await getTranslations("ads.tabs");
  const tabs = [
    { key: "screens", href: `/${locale}/screens` },
    { key: "ads", href: `/${locale}/screens/ads` },
    { key: "playlists", href: `/${locale}/screens/playlists` },
    { key: "stats", href: `/${locale}/screens/stats` },
  ] as const;
  return (
    <nav className="mb-6 flex gap-1 border-b border-line" aria-label={t("label")}>
      {tabs.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          aria-current={tab.key === active ? "page" : undefined}
          className={`-mb-px border-b-2 px-4 py-2 text-sm font-semibold ${tab.key === active ? "border-saffron text-ink" : "border-transparent text-ink-2 hover:text-ink"}`}
        >
          {t(tab.key)}
        </Link>
      ))}
    </nav>
  );
}

/** "640 KB" or "12.4 MB" (the units read the same in all three languages). */
const size = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

export async function AdminAdsBody({ locale }: { locale: Locale }) {
  const { actor, access } = await session(locale);
  const t = await getTranslations("ads");
  const c = await getTranslations("catalog");
  const list = await listAds(actor);
  if (!list) return <p className="mx-auto max-w-6xl px-6 py-10">{c("errors.forbidden")}</p>;
  const edit = canScreens(access, "edit");
  const stores = (await adStoreOptions(actor))
    .map((s) => ({ id: s.id, text: `${pickText(s.name, locale)}${s.unit ? ` · ${s.unit}` : ""}` }))
    .sort((a, b) => a.text.localeCompare(b.text, HTML_LANG[locale]));
  const day = new Intl.DateTimeFormat(HTML_LANG[locale], { dateStyle: "medium", timeZone: "Asia/Tashkent" });
  return (
    <section className="mx-auto max-w-6xl px-6 py-10">
      <ScreensTabs locale={locale} active="ads" />
      <PageHead title={t("title")} action={<span className="text-sm text-ink-2 tabular-nums">{t("summary", { running: list.filter((a) => a.phase === "running").length, total: list.length })}</span>} />
      <p className="mt-2 max-w-3xl text-sm text-ink-2">{t("intro")}</p>
      {edit && (
        <div className="mt-6 rounded-[12px] border border-line bg-surface p-5">
          <h2 className="mb-3 text-lg font-bold">{t("new")}</h2>
          <AdUpload />
        </div>
      )}
      {list.length === 0 ? (
        <p className="mt-6 rounded-[10px] border border-line bg-surface p-6 text-ink-2">{t("empty")}</p>
      ) : (
        <ul className="mt-6 grid gap-3">
          {list.map((ad) => (
            <li key={ad.id} className="rounded-[12px] border border-line bg-surface p-4" data-ad-row={ad.id}>
              <div className="flex flex-wrap items-center gap-4">
                <Thumb ad={ad} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    {ad.title}
                    <span className={`ml-2 rounded-full px-2.5 py-0.5 text-xs font-bold ${PHASE_TONE[ad.phase]}`}>{t(`phase.${ad.phase}`)}</span>
                  </p>
                  <p className="mt-0.5 text-sm text-ink-2">
                    {t(`kind.${ad.kind}`)} · {t(`orientation.${ad.orientation}`)} · {ad.kind === "image" ? t("seconds", { n: ad.durationS }) : t("toEnd")} · {size(ad.bytes)}
                    {ad.storeName && ` · ${pickText(ad.storeName, locale)}`}
                    {(ad.startsAt || ad.endsAt) && ` · ${ad.startsAt ? day.format(ad.startsAt) : "…"} – ${ad.endsAt ? day.format(new Date(ad.endsAt.getTime() - 1)) : "…"}`}
                    {` · ${t("inPlaylists", { n: ad.playlists })}`}
                  </p>
                </div>
                {edit && (
                  <div className="flex flex-wrap items-center gap-2">
                    <CodeToggle id={ad.id} active={ad.active} toggle={setAdActiveAction} />
                    <DeleteAdButton id={ad.id} used={ad.playlists} />
                  </div>
                )}
              </div>
              {edit && (
                <details className="mt-3">
                  <summary className="cursor-pointer text-sm text-ink-2">{t("edit")}</summary>
                  <div className="mt-3">
                    <AdForm
                      id={ad.id}
                      kind={ad.kind}
                      stores={stores}
                      initial={{
                        title: ad.title,
                        orientation: ad.orientation,
                        durationS: String(ad.durationS),
                        storeId: ad.storeId ?? "",
                        from: ad.startsAt ? tashkentDay(ad.startsAt) : "",
                        to: ad.endsAt ? lastDay(ad.endsAt) : "",
                      }}
                    />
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

export async function AdminPlaylistsBody({ locale }: { locale: Locale }) {
  const { actor, access } = await session(locale);
  const t = await getTranslations("ads");
  const c = await getTranslations("catalog");
  const list = await listPlaylists(actor);
  if (!list) return <p className="mx-auto max-w-6xl px-6 py-10">{c("errors.forbidden")}</p>;
  const edit = canScreens(access, "edit");
  return (
    <section className="mx-auto max-w-6xl px-6 py-10">
      <ScreensTabs locale={locale} active="playlists" />
      <PageHead title={t("playlistsTitle")} />
      <p className="mt-2 max-w-3xl text-sm text-ink-2">{t("playlistsIntro")}</p>
      {edit && (
        <div className="mt-6 rounded-[12px] border border-line bg-surface p-5">
          <PlaylistCreateForm />
        </div>
      )}
      {list.length === 0 ? (
        <p className="mt-6 rounded-[10px] border border-line bg-surface p-6 text-ink-2">{t("playlistsEmpty")}</p>
      ) : (
        <ul className="mt-6 grid gap-3">
          {list.map((p) => (
            <li key={p.id}>
              <Link href={`/${locale}/screens/playlists/${p.id}`} className="block rounded-[12px] border border-line bg-surface p-4 hover:border-ink/30" data-playlist={p.id}>
                <p className="font-semibold">{p.name}</p>
                <p className="mt-0.5 text-sm text-ink-2">
                  {t("items", { n: p.items })} · {p.screens.length ? p.screens.map((s) => s.name).join(", ") : t("noScreensYet")}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export async function AdminPlaylistBody({ locale, id }: { locale: Locale; id: string }) {
  const { actor, access } = await session(locale);
  const t = await getTranslations("ads");
  const c = await getTranslations("catalog");
  const [playlist, ads] = await Promise.all([getPlaylist(actor, id), listAds(actor)]);
  if (!playlist || !ads) return <p className="mx-auto max-w-6xl px-6 py-10">{c("errors.notFound")}</p>;
  const edit = canScreens(access, "edit");
  const options = ads.map((a) => ({ id: a.id, title: a.title, kind: a.kind, url: a.url, orientation: a.orientation, phase: a.phase, durationS: a.durationS }));
  const byId = new Map(ads.map((a) => [a.id, a]));
  // How many slots a screen of each orientation will skip (the ad is for the other shape).
  const mismatch = { portrait: 0, landscape: 0 };
  for (const slot of playlist.slots) {
    const o = byId.get(slot.adId)?.orientation;
    if (o === "portrait") mismatch.landscape++;
    if (o === "landscape") mismatch.portrait++;
  }
  const screens: ScreenOption[] = playlist.screens.map((s) => ({ id: s.id, name: s.name, orientation: s.orientation, active: s.active, otherPlaylist: Boolean(s.playlistId && s.playlistId !== playlist.id) }));
  return (
    <section className="mx-auto max-w-6xl px-6 py-10">
      <ScreensTabs locale={locale} active="playlists" />
      <PageHead
        title={playlist.name}
        action={
          edit && (
            <span className="flex gap-2">
              <DuplicatePlaylistButton id={playlist.id} hrefBase={`/${locale}/screens/playlists`} />
              <DeletePlaylistButton id={playlist.id} listHref={`/${locale}/screens/playlists`} />
            </span>
          )
        }
      />
      <div className="mt-6 grid gap-6 lg:grid-cols-[3fr_2fr]">
        <div className="rounded-[12px] border border-line bg-surface p-5">
          <h2 className="mb-3 text-lg font-bold">{t("order")}</h2>
          <PlaylistEditor
            id={playlist.id}
            name={playlist.name}
            slots={playlist.slots}
            background={playlist.background}
            backgroundAdId={playlist.backgroundAdId}
            ads={options}
            canEdit={edit}
          />
        </div>
        <div className="rounded-[12px] border border-line bg-surface p-5">
          <h2 className="mb-1 text-lg font-bold">{t("screensTitle")}</h2>
          <p className="mb-3 text-sm text-ink-2">{t("screensHint")}</p>
          <PlaylistScreens id={playlist.id} screens={screens} initial={playlist.screens.filter((s) => s.playlistId === playlist.id).map((s) => s.id)} mismatch={mismatch} canEdit={edit} />
        </div>
      </div>
    </section>
  );
}
