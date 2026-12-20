// Admin QR points (Stage 4 C-D; F15a, F19): the list with counters, a new
// sticker, and one point's page with its 30-day chart, the printable sticker
// and the edit form.
import Link from "next/link";
import QRCode from "qrcode";
import { getTranslations } from "next-intl/server";
import { PageHead, session } from "@/components/admin/pages";
import { CodeToggle } from "@/components/promotions/PromoCodeForms";
import { pickText, type LocalizedText } from "@/lib/catalog";
import { canMap } from "@/lib/permissions";
import type { DayCount } from "@/lib/qr";
import { HTML_LANG, type Locale } from "@/lib/routing";
import * as qr from "@/server/qr";
import { setQrPointActiveAction } from "@/server/qr-actions";
import { PrintButton, QrPointForm, type ZoneOption } from "./QrForms";

/** The address printed on stickers: the public site + /q/<code>, no locale (the phone's language picks it). */
function stickerUrl(code: string): string {
  const site =
    process.env.SITE_ORIGIN?.trim() ||
    process.env.ADMIN_ORIGIN?.trim().replace("://admin.", "://") ||
    "http://localhost:3000";
  return `${site.replace(/\/$/, "")}/q/${code}`;
}

async function zoneOptions(locale: Locale): Promise<{ options: ZoneOption[]; names: Map<string, string> }> {
  const t = await getTranslations("qr");
  const zones = await qr.qrZones();
  const options = zones.map((z) => ({
    key: z.key,
    text: `${z.label ? pickText(z.label, locale) : t(`zoneType.${z.type}`)} · ${pickText(z.floorName, locale)}`,
  }));
  return { options, names: new Map(options.map((o) => [o.key, o.text])) };
}

export async function AdminQrBody({ locale }: { locale: Locale }) {
  const { actor, access } = await session(locale);
  const t = await getTranslations("qr");
  const c = await getTranslations("catalog");
  const list = await qr.listQrPoints(actor);
  if (!list) return <p className="mx-auto max-w-6xl px-6 py-10">{c("errors.forbidden")}</p>;
  const canEdit = canMap(access, "edit");
  const { options, names } = await zoneOptions(locale);
  const sum = (k: keyof qr.Counts) => list.reduce((s, p) => s + p.site[k] + p.bot[k], 0);
  return (
    <section className="mx-auto max-w-6xl px-6 py-10">
      <PageHead title={t("title")} action={<span className="text-sm text-ink-2 tabular-nums">{t("summary", { today: sum("today"), week: sum("week") })}</span>} />
      <p className="mt-2 max-w-3xl text-sm text-ink-2">{t("intro")}</p>
      {canEdit && (
        <div className="mt-6 rounded-[12px] border border-line bg-surface p-5">
          <h2 className="mb-3 text-lg font-bold">{t("new")}</h2>
          {options.length === 0 && <p className="mb-3 rounded-lg bg-warning-soft px-3 py-2 text-sm">{t("noZones")}</p>}
          <QrPointForm zones={options} />
        </div>
      )}
      {list.length === 0 ? (
        <p className="mt-6 rounded-[10px] border border-line bg-surface p-6 text-ink-2">{t("empty")}</p>
      ) : (
        <div className="mt-6 overflow-x-auto rounded-[10px] border border-line bg-surface">
          <table className="w-full min-w-[820px] text-sm">
            <thead className="bg-subtle text-left text-xs tracking-wide text-ink-3 uppercase">
              <tr>
                <th className="px-4 py-2.5">{t("col.point")}</th>
                <th className="px-4 py-2.5">{t("col.zone")}</th>
                <th className="px-4 py-2.5">{t("col.target")}</th>
                <th className="px-4 py-2.5 text-right">{t("col.today")}</th>
                <th className="px-4 py-2.5 text-right">{t("col.week")}</th>
                <th className="px-4 py-2.5 text-right">{t("col.month")}</th>
                <th className="px-4 py-2.5 text-right">{t("col.split")}</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {list.map((p) => (
                <tr key={p.id} className={`border-t border-line ${p.active ? "" : "text-ink-3"}`} data-qr={p.code}>
                  <td className="px-4 py-2.5">
                    <Link href={`/${locale}/qr/${p.id}`} className="font-semibold hover:underline">
                      {pickText(p.label as LocalizedText, locale)}
                    </Link>
                    <span className="ml-2 font-mono text-xs text-ink-3">{p.code}</span>
                    {!p.active && <span className="ml-2 rounded-full bg-ink/8 px-2 py-0.5 text-xs font-bold">{t("off")}</span>}
                  </td>
                  <td className="px-4 py-2.5">
                    {p.zoneKey ? (
                      p.zoneOnMap ? (
                        names.get(p.zoneKey)
                      ) : (
                        <span className="font-semibold text-coral-ink">{t("zoneGone")}</span>
                      )
                    ) : (
                      <span className="text-ink-3">{t("field.noZone")}</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5">{t(`target.${p.target}`)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{p.site.today + p.bot.today}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{p.site.week + p.bot.week}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{p.site.month + p.bot.month}</td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap tabular-nums">
                    {t("splitValue", { site: p.site.total, bot: p.bot.total })}
                  </td>
                  <td className="px-4 py-2.5 text-right">{canEdit && <CodeToggle id={p.id} active={p.active} toggle={setQrPointActiveAction} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// Chart colours, validated for colour-blind separation and contrast in both themes.
const SITE_BAR = "bg-[#b57900] dark:bg-[#c08410]";
const BOT_BAR = "bg-[#7c5cff] dark:bg-[#9b82ff]";

/** 30 days of scans as stacked bars (site below, bot on top), with a table for screen readers. */
async function ScanChart({ locale, days }: { locale: Locale; days: DayCount[] }) {
  const t = await getTranslations("qr");
  const max = Math.max(1, ...days.map((d) => d.site + d.bot));
  const fmt = new Intl.DateTimeFormat(HTML_LANG[locale], { day: "numeric", month: "short", timeZone: "UTC" });
  const label = (day: string) => fmt.format(new Date(`${day}T00:00:00Z`));
  return (
    <figure className="rounded-[12px] border border-line bg-surface p-5">
      <figcaption className="flex flex-wrap items-center justify-between gap-3">
        <span className="font-bold">{t("chart.title")}</span>
        <span className="flex gap-4 text-xs text-ink-2">
          <span className="inline-flex items-center gap-1.5">
            <span className={`size-2.5 rounded-sm ${SITE_BAR}`} aria-hidden />
            {t("channel.site")}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className={`size-2.5 rounded-sm ${BOT_BAR}`} aria-hidden />
            {t("channel.bot")}
          </span>
        </span>
      </figcaption>
      <div className="mt-4 flex h-40 items-end gap-[2px] border-b border-line" aria-hidden>
        {days.map((d) => {
          const total = d.site + d.bot;
          return (
            <div key={d.day} className="group relative flex h-full flex-1 flex-col justify-end">
              <div className="flex flex-col gap-[2px]" style={{ height: `${(total / max) * 100}%` }}>
                {d.bot > 0 && <div className={`rounded-t-[4px] ${BOT_BAR}`} style={{ flexGrow: d.bot }} />}
                {d.site > 0 && <div className={`${d.bot > 0 ? "" : "rounded-t-[4px]"} ${SITE_BAR}`} style={{ flexGrow: d.site }} />}
              </div>
              <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 rounded-md bg-ink px-2 py-1 text-xs whitespace-nowrap text-surface group-hover:block">
                {label(d.day)}: {t("splitValue", { site: d.site, bot: d.bot })}
              </span>
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex justify-between text-xs text-ink-3 tabular-nums" aria-hidden>
        <span>{label(days[0].day)}</span>
        <span>{t("chart.max", { n: max })}</span>
        <span>{label(days[days.length - 1].day)}</span>
      </div>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-ink-2">{t("chart.table")}</summary>
        <table className="mt-2 w-full text-sm tabular-nums">
          <thead className="text-left text-xs text-ink-3">
            <tr>
              <th className="py-1">{t("chart.day")}</th>
              <th className="py-1 text-right">{t("channel.site")}</th>
              <th className="py-1 text-right">{t("channel.bot")}</th>
            </tr>
          </thead>
          <tbody>
            {[...days].reverse().map((d) => (
              <tr key={d.day} className="border-t border-line">
                <td className="py-1">{label(d.day)}</td>
                <td className="py-1 text-right">{d.site}</td>
                <td className="py-1 text-right">{d.bot}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

export async function AdminQrPointBody({ locale, id }: { locale: Locale; id: string }) {
  const { actor, access } = await session(locale);
  const t = await getTranslations("qr");
  const detail = await qr.getQrPoint(actor, id);
  if (!detail) return <p className="mx-auto max-w-6xl px-6 py-10">{t("notFound")}</p>;
  const { point: p, days } = detail;
  const canEdit = canMap(access, "edit");
  const { options, names } = await zoneOptions(locale);
  // Keep a zone the new map dropped selectable, so saving does not clear it by accident.
  if (p.zoneKey && !names.has(p.zoneKey)) options.unshift({ key: p.zoneKey, text: t("zoneGone") });
  const url = stickerUrl(p.code);
  const svg = await QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
  const img = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  const label = pickText(p.label as LocalizedText, locale);
  const tiles: { key: keyof qr.Counts; text: string }[] = [
    { key: "today", text: t("col.today") },
    { key: "week", text: t("col.week") },
    { key: "month", text: t("col.month") },
    { key: "total", text: t("col.total") },
  ];
  return (
    <section className="mx-auto max-w-6xl px-6 py-10">
      <Link href={`/${locale}/qr`} className="text-sm font-semibold text-ink-3 hover:text-ink print:hidden">
        ← {t("title")}
      </Link>
      <div className="mt-2 print:hidden">
        <PageHead
          title={label}
          action={canEdit ? <CodeToggle id={p.id} active={p.active} toggle={setQrPointActiveAction} /> : undefined}
        />
        {!p.active && <p className="mt-2 rounded-lg bg-warning-soft px-3 py-2 text-sm">{t("offHint")}</p>}
        {p.zoneKey && !p.zoneOnMap && <p className="mt-2 rounded-lg bg-warning-soft px-3 py-2 text-sm">{t("zoneGoneHint")}</p>}
      </div>

      <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 print:hidden">
        {tiles.map((x) => (
          <div key={x.key} className="rounded-[12px] border border-line bg-surface p-4">
            <dt className="text-xs font-semibold tracking-wide text-ink-3 uppercase">{x.text}</dt>
            <dd className="mt-1 text-2xl font-bold tabular-nums">{p.site[x.key] + p.bot[x.key]}</dd>
            <dd className="text-xs text-ink-2 tabular-nums">{t("splitValue", { site: p.site[x.key], bot: p.bot[x.key] })}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="print:hidden">
          <ScanChart locale={locale} days={days} />
        </div>
        <div className="grid content-start gap-3 rounded-[12px] border border-line bg-white p-5 text-center text-black" data-sticker>
          <p className="text-lg font-extrabold">{t("sticker.title")}</p>
          {/* eslint-disable-next-line @next/next/no-img-element -- SVG drawn on the server for printing */}
          <img src={img} alt={t("sticker.alt", { label })} width={240} height={240} className="mx-auto size-60" />
          <p className="text-sm font-semibold">{label}</p>
          <p className="font-mono text-xs break-all text-neutral-600" data-sticker-url>
            {url}
          </p>
          <div className="flex justify-center gap-2 print:hidden">
            <PrintButton label={t("sticker.print")} />
            <a href={img} download={`qr-${p.code}.svg`} className="btn">
              {t("sticker.download")}
            </a>
          </div>
        </div>
      </div>

      {canEdit && (
        <div className="mt-8 rounded-[12px] border border-line bg-surface p-5 print:hidden">
          <h2 className="mb-3 text-lg font-bold">{t("edit")}</h2>
          <QrPointForm
            id={p.id}
            zones={options}
            initial={{ zoneKey: p.zoneKey ?? "", label: p.label as LocalizedText, target: p.target }}
          />
        </div>
      )}
    </section>
  );
}
