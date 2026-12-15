// Admin map pages (Stage 3, F18): the editor and the version history.
// Each body reads the session first (requireStaff) and renders per request.
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { HTML_LANG, type Locale } from "@/lib/routing";
import * as map from "@/server/map";
import { requireStaff } from "@/components/staff/require-staff";
import { MapEditor, OpenDraftButton } from "@/components/map-editor/MapEditor";

async function actor(locale: Locale): Promise<map.Actor> {
  const s = await requireStaff("admin", locale);
  return { userId: s.userId, access: s.access };
}

function Forbidden({ text }: { text: string }) {
  return (
    <section className="mx-auto max-w-6xl px-6 py-10">
      <p className="rounded-[10px] bg-warning-soft p-5">{text}</p>
    </section>
  );
}

export async function MapEditorBody({ locale }: { locale: Locale }) {
  const who = await actor(locale);
  const t = await getTranslations("map");
  const c = await getTranslations("catalog");
  const state = await map.getEditorState(who);
  if (!state) return <Forbidden text={c("errors.forbidden")} />;

  if (!state.draft) {
    return (
      <section className="mx-auto grid max-w-3xl gap-4 px-6 py-12">
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        {state.published && <p className="text-ink-2">{t("live", { n: state.published.number })}</p>}
        <p className="text-ink-2">{state.canEdit ? t("noDraft") : t("readOnly")}</p>
        <div className="flex flex-wrap gap-2">
          {state.canEdit && <OpenDraftButton label={t("openDraft")} href={`/${locale}/map`} />}
          <Link className="btn" href={`/${locale}/map/versions`}>{t("versions")}</Link>
        </div>
      </section>
    );
  }

  return (
    <MapEditor
      locale={locale}
      draftId={state.draft.id}
      number={state.draft.number}
      revision={state.draft.revision}
      doc={state.draft.doc}
      publishedNumber={state.published?.number ?? null}
      stores={state.stores.map((s) => ({ id: s.id, name: s.name, unit: s.unit, logoUrl: s.logoUrl, status: s.status, categories: s.categories }))}
      canEdit={state.canEdit}
      canPublish={state.canPublish}
    />
  );
}

export async function MapVersionsBody({ locale }: { locale: Locale }) {
  const who = await actor(locale);
  const t = await getTranslations("map");
  const c = await getTranslations("catalog");
  const versions = await map.listVersions(who);
  if (!versions) return <Forbidden text={c("errors.forbidden")} />;
  const state = await map.getEditorState(who);
  const hasDraft = versions.some((v) => v.status === "draft");
  const date = new Intl.DateTimeFormat(HTML_LANG[locale], { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tashkent" });
  const tone = { draft: "bg-saffron-soft text-saffron-ink", published: "bg-mint/15", archived: "bg-ink/8 text-ink-3" } as const;

  return (
    <section className="mx-auto grid max-w-6xl gap-5 px-6 py-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href={`/${locale}/map`} className="text-sm text-ink-2 hover:text-ink">{t("back")}</Link>
          <h1 className="mt-1 text-2xl font-bold">{t("versionsTitle")}</h1>
          <p className="mt-1 max-w-3xl text-sm text-ink-2">{t("versionsIntro")}</p>
        </div>
        {!hasDraft && state?.canEdit && <OpenDraftButton label={t("openDraft")} href={`/${locale}/map`} />}
      </div>
      <div className="overflow-x-auto rounded-[14px] border border-line bg-surface">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs text-ink-3">
              {(["number", "status", "size", "date", "note"] as const).map((k) => <th key={k} className="px-4 py-3 font-semibold">{t(`col.${k}`)}</th>)}
              <th />
            </tr>
          </thead>
          <tbody>
            {versions.map((v) => (
              <tr key={v.id} className="border-b border-line last:border-0">
                <td className="px-4 py-3 font-bold">v{v.number}</td>
                <td className="px-4 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${tone[v.status]}`}>{t(`status.${v.status}`)}</span></td>
                <td className="px-4 py-3 tabular-nums">{v.summary.floors} · {v.summary.zones}</td>
                <td className="px-4 py-3 whitespace-nowrap">{date.format(v.publishedAt ?? v.updatedAt)}</td>
                <td className="max-w-[320px] px-4 py-3 text-ink-2">{v.note ?? "—"}</td>
                <td className="px-4 py-3 text-right">
                  {v.status === "draft" ? (
                    <Link className="btn btn-sm" href={`/${locale}/map`}>{t("openEditor")}</Link>
                  ) : (
                    !hasDraft && state?.canEdit && <OpenDraftButton label={t("fromThis")} fromId={v.id} href={`/${locale}/map`} />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
