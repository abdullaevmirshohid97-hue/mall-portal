// Admin "Statistika" for screens (Stage 5 D; F34, F36): ads shown, kiosk
// opens, routes and QR scans per day, ad, screen and store.
import Link from "next/link";
import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { PageHead, session } from "@/components/admin/pages";
import { pickText } from "@/lib/catalog";
import { HTML_LANG, type Locale } from "@/lib/routing";
import { getScreenStats, STAT_PERIODS } from "@/server/screen-stats";
import { ScreensTabs } from "./admin-ads";

function Table({ head, children, empty }: { head: ReactNode[]; children: ReactNode; empty?: string | false }) {
  return (
    <div className="overflow-x-auto rounded-[12px] border border-line bg-surface">
      <table className="w-full text-sm">
        <thead className="text-left text-ink-2">
          <tr className="border-b border-line">
            {head.map((h, i) => (
              <th key={i} className={`px-4 py-2.5 font-semibold ${i ? "text-right" : ""}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="tabular-nums">{children}</tbody>
      </table>
      {empty && <p className="p-4 text-ink-2">{empty}</p>}
    </div>
  );
}

const Num = ({ n }: { n: number }) => <td className="px-4 py-2 text-right">{n.toLocaleString("ru-RU")}</td>;

export async function AdminScreenStatsBody({ locale, days }: { locale: Locale; days: number }) {
  const { actor } = await session(locale);
  const t = await getTranslations("screenStats");
  const c = await getTranslations("catalog");
  const r = await getScreenStats(actor, days);
  if (!r) return <p className="mx-auto max-w-6xl px-6 py-10">{c("errors.forbidden")}</p>;
  const day = new Intl.DateTimeFormat(HTML_LANG[locale], { day: "numeric", month: "short", weekday: "short", timeZone: "UTC" });
  const seen = new Intl.DateTimeFormat(HTML_LANG[locale], { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Tashkent" });
  const k = ["ad_shown", "kiosk_open", "route", "qr_scan"] as const;
  return (
    <section className="mx-auto max-w-6xl px-6 py-10" data-screen-stats>
      <ScreensTabs locale={locale} active="stats" />
      <PageHead
        title={t("title")}
        action={
          <nav className="flex gap-1" aria-label={t("period")}>
            {STAT_PERIODS.map((p) => (
              <Link
                key={p}
                href={`/${locale}/screens/stats?days=${p}`}
                aria-current={p === r.days ? "page" : undefined}
                className={`rounded-full px-3 py-1.5 text-sm font-semibold ${p === r.days ? "bg-primary text-on-primary" : "text-ink-2 hover:bg-ink/5"}`}
              >
                {t("days", { n: p })}
              </Link>
            ))}
          </nav>
        }
      />
      <p className="mt-2 max-w-3xl text-sm text-ink-2">{t("intro")}</p>

      <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4" data-stat-totals>
        {k.map((kind) => (
          <div key={kind} className="rounded-[12px] border border-line bg-surface p-4">
            <dt className="text-sm text-ink-2">{t(`kind.${kind}`)}</dt>
            <dd className="mt-1 text-2xl font-bold tabular-nums">{r.totals[kind].toLocaleString("ru-RU")}</dd>
          </div>
        ))}
      </dl>

      <h2 className="mt-8 mb-3 text-lg font-bold">{t("byDay")}</h2>
      <Table head={[t("day"), ...k.map((x) => t(`kind.${x}`))]} empty={!r.byDay.length && t("empty")}>
        {r.byDay.map((d) => (
          <tr key={d.day} className="border-b border-line last:border-0">
            <td className="px-4 py-2">{day.format(new Date(`${d.day}T00:00:00Z`))}</td>
            {k.map((x) => (
              <Num key={x} n={d.counts[x]} />
            ))}
          </tr>
        ))}
      </Table>

      <h2 className="mt-8 mb-1 text-lg font-bold">{t("ads")}</h2>
      <p className="mb-3 text-sm text-ink-2">{t("adsHint")}</p>
      <Table head={[t("ad"), t("kind.ad_shown"), t("kind.kiosk_open"), t("routesToStore")]} empty={!r.ads.length && t("empty")}>
        {r.ads.map((a) => (
          <tr key={a.id} className="border-b border-line last:border-0" data-stat-ad={a.id}>
            <td className="px-4 py-2">{a.title}</td>
            <Num n={a.shown} />
            <Num n={a.opens} />
            {a.hasStore ? <Num n={a.routesToStore} /> : <td className="px-4 py-2 text-right text-ink-3">{t("noStore")}</td>}
          </tr>
        ))}
      </Table>

      <h2 className="mt-8 mb-3 text-lg font-bold">{t("screens")}</h2>
      <Table head={[t("screen"), ...k.map((x) => t(`kind.${x}`)), t("lastSeen")]} empty={!r.screens.length && t("empty")}>
        {r.screens.map((s) => (
          <tr key={s.id} className="border-b border-line last:border-0" data-stat-screen={s.id}>
            <td className="px-4 py-2">
              {s.name} <span className="text-xs text-ink-3">· {t(`screenKind.${s.kind}`)}</span>
            </td>
            {k.map((x) => (
              <Num key={x} n={s.counts[x]} />
            ))}
            <td className="px-4 py-2 text-right text-ink-2">{s.lastSeenAt ? seen.format(s.lastSeenAt) : "—"}</td>
          </tr>
        ))}
      </Table>

      <h2 className="mt-8 mb-3 text-lg font-bold">{t("stores")}</h2>
      <Table head={[t("store"), t("kind.route"), t("kind.qr_scan")]} empty={!r.stores.length && t("empty")}>
        {r.stores.map((s) => (
          <tr key={s.id} className="border-b border-line last:border-0" data-stat-store={s.id}>
            <td className="px-4 py-2">{pickText(s.name, locale)}</td>
            <Num n={s.routes} />
            <Num n={s.scans} />
          </tr>
        ))}
      </Table>
    </section>
  );
}
