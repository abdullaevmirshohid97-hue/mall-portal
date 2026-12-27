// Admin "Analitika" (Stage 7 A; PRD F12, F28): site and bot visits, store
// cards, contact clicks, searches (and what people did not find), sources.
// Counters only: nothing here names a visitor.
import Link from "next/link";
import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { PageHead, session } from "@/components/admin/pages";
import { pickText } from "@/lib/catalog";
import { contactsOf, GROUPS, PERIODS, type Counts, type Group } from "@/lib/analytics";
import { HTML_LANG, type Locale } from "@/lib/routing";
import { getSiteStats } from "@/server/analytics";

const fmt = (n: number) => n.toLocaleString("ru-RU");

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

const Num = ({ n }: { n: number }) => <td className="px-4 py-2 text-right">{fmt(n)}</td>;

function Tabs<T extends string | number>({ label, items, active, href, text }: { label: string; items: readonly T[]; active: T; href: (v: T) => string; text: (v: T) => string }) {
  return (
    <nav className="flex gap-1" aria-label={label}>
      {items.map((v) => (
        <Link
          key={String(v)}
          href={href(v)}
          aria-current={v === active ? "page" : undefined}
          className={`rounded-full px-3 py-1.5 text-sm font-semibold ${v === active ? "bg-primary text-on-primary" : "text-ink-2 hover:bg-ink/5"}`}
        >
          {text(v)}
        </Link>
      ))}
    </nav>
  );
}

/** One series (page views), so no legend; each bar has its value on hover and the table below has every number. */
function Bars({ rows, label, caption }: { rows: { label: string; value: number }[]; label: string; caption: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <figure className="rounded-[12px] border border-line bg-surface p-4" data-analytics-chart>
      <figcaption className="mb-3 text-sm font-semibold text-ink-2">{caption}</figcaption>
      <div className="flex h-40 items-end gap-[2px]" role="img" aria-label={label}>
        {rows.map((r) => (
          <div key={r.label} className="group relative flex h-full min-w-[4px] flex-1 items-end" title={`${r.label}: ${fmt(r.value)}`}>
            <div className="w-full rounded-t-[4px] bg-ink/70 group-hover:bg-ink" style={{ height: `${(r.value / max) * 100}%`, minHeight: r.value ? 2 : 0 }} />
            <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 rounded-md bg-primary px-2 py-1 text-xs whitespace-nowrap text-on-primary group-hover:block">
              {r.label}: {fmt(r.value)}
            </span>
          </div>
        ))}
      </div>
      <div className="mt-2 flex justify-between text-xs text-ink-3">
        <span>{rows[0]?.label}</span>
        <span>{rows.at(-1)?.label}</span>
      </div>
    </figure>
  );
}

const searches = (c: Counts) => c.search + c.search_empty;

export async function AdminAnalyticsBody({ locale, days, group }: { locale: Locale; days: unknown; group: unknown }) {
  const { actor } = await session(locale);
  const t = await getTranslations("analytics");
  const c = await getTranslations("catalog");
  const r = await getSiteStats(actor, days, group);
  if (!r) return <p className="mx-auto max-w-6xl px-6 py-10">{c("errors.forbidden")}</p>;

  const dayFmt = new Intl.DateTimeFormat(HTML_LANG[locale], { day: "numeric", month: "short", timeZone: "UTC" });
  const monthFmt = new Intl.DateTimeFormat(HTML_LANG[locale], { month: "long", year: "numeric", timeZone: "UTC" });
  const bucketLabel = (b: string) =>
    r.group === "month" ? monthFmt.format(new Date(`${b}-01T00:00:00Z`)) : r.group === "week" ? t("weekOf", { day: dayFmt.format(new Date(`${b}T00:00:00Z`)) }) : dayFmt.format(new Date(`${b}T00:00:00Z`));
  const href = (d: number, g: Group) => `/${locale}/analytics?days=${d}&by=${g}`;
  const tiles: { key: string; value: number }[] = [
    { key: "page_view", value: r.totals.page_view },
    { key: "store_view", value: r.totals.store_view },
    { key: "searches", value: searches(r.totals) },
    { key: "contacts", value: contactsOf(r.totals) },
    { key: "promo_view", value: r.totals.promo_view },
  ];
  const nothing = Object.values(r.totals).every((n) => n === 0);

  return (
    <section className="mx-auto max-w-6xl px-6 py-10" data-analytics>
      <PageHead
        title={t("title")}
        action={
          <div className="flex flex-wrap gap-3">
            <Tabs label={t("period")} items={PERIODS} active={r.days} href={(d) => href(d, r.group)} text={(d) => t("days", { n: d })} />
            <Tabs label={t("groupBy")} items={GROUPS} active={r.group} href={(g) => href(r.days, g)} text={(g) => t(`group.${g}`)} />
          </div>
        }
      />
      <p className="mt-2 max-w-3xl text-sm text-ink-2">{t("intro")}</p>

      <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5" data-analytics-totals>
        {tiles.map((x) => (
          <div key={x.key} className="rounded-[12px] border border-line bg-surface p-4" data-total={x.key}>
            <dt className="text-sm text-ink-2">{t(`tile.${x.key}`)}</dt>
            <dd className="mt-1 text-2xl font-bold tabular-nums">{fmt(x.value)}</dd>
          </div>
        ))}
      </dl>
      {nothing && <p className="mt-4 rounded-[12px] border border-line bg-surface p-4 text-ink-2">{t("empty")}</p>}

      <div className="mt-8">
        <Bars caption={t("chart")} label={t("chartLabel", { from: r.from, to: r.to })} rows={r.series.map((s) => ({ label: bucketLabel(s.bucket), value: s.counts.page_view }))} />
      </div>

      <h2 className="mt-8 mb-3 text-lg font-bold">{t(`byGroup.${r.group}`)}</h2>
      <Table head={[t(`group.${r.group}`), t("tile.page_view"), t("tile.store_view"), t("tile.searches"), t("tile.contacts"), t("tile.promo_view")]}>
        {[...r.series].reverse().map((s) => (
          <tr key={s.bucket} className="border-b border-line last:border-0">
            <td className="px-4 py-2">{bucketLabel(s.bucket)}</td>
            <Num n={s.counts.page_view} />
            <Num n={s.counts.store_view} />
            <Num n={searches(s.counts)} />
            <Num n={contactsOf(s.counts)} />
            <Num n={s.counts.promo_view} />
          </tr>
        ))}
      </Table>

      <h2 className="mt-8 mb-1 text-lg font-bold">{t("sources")}</h2>
      <p className="mb-3 text-sm text-ink-2">{t("sourcesHint")}</p>
      <Table head={[t("source"), t("tile.page_view"), t("allEvents")]} empty={!r.sources.length && t("none")}>
        {r.sources.map((s) => (
          <tr key={s.source} className="border-b border-line last:border-0" data-source={s.source}>
            <td className="px-4 py-2">{t(`src.${s.source}`)}</td>
            <Num n={s.pageViews} />
            <Num n={s.events} />
          </tr>
        ))}
      </Table>

      <h2 className="mt-8 mb-1 text-lg font-bold">{t("stores")}</h2>
      <p className="mb-3 text-sm text-ink-2">{t("storesHint")}</p>
      <Table head={[t("store"), t("tile.store_view"), t("kind.contact_phone"), t("kind.contact_telegram"), t("kind.contact_route"), t("kind.contact_bot"), t("tile.contacts")]} empty={!r.stores.length && t("none")}>
        {r.stores.map((s) => (
          <tr key={s.id} className="border-b border-line last:border-0" data-store-row={s.slug}>
            <td className="px-4 py-2">{pickText(s.name, locale)}</td>
            <Num n={s.views} />
            <Num n={s.phone} />
            <Num n={s.telegram} />
            <Num n={s.route} />
            <Num n={s.bot} />
            <Num n={s.contacts} />
          </tr>
        ))}
      </Table>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <div>
          <h2 className="mb-1 text-lg font-bold">{t("terms")}</h2>
          <p className="mb-3 text-sm text-ink-2">{t("termsHint")}</p>
          <Table head={[t("term"), t("times")]} empty={!r.terms.length && t("none")}>
            {r.terms.map((x) => (
              <tr key={x.term ?? ""} className="border-b border-line last:border-0" data-term={x.term ?? ""}>
                <td className="px-4 py-2">{x.term ?? <span className="text-ink-3">{t("otherTerms")}</span>}</td>
                <Num n={x.count} />
              </tr>
            ))}
          </Table>
        </div>
        <div>
          <h2 className="mb-1 text-lg font-bold">{t("emptyTerms")}</h2>
          <p className="mb-3 text-sm text-ink-2">{t("emptyTermsHint")}</p>
          <Table head={[t("term"), t("times")]} empty={!r.emptyTerms.length && t("none")}>
            {r.emptyTerms.map((x) => (
              <tr key={x.term ?? ""} className="border-b border-line last:border-0" data-empty-term={x.term ?? ""}>
                <td className="px-4 py-2">{x.term ?? <span className="text-ink-3">{t("otherTerms")}</span>}</td>
                <Num n={x.count} />
              </tr>
            ))}
          </Table>
        </div>
      </div>
      <p className="mt-6 text-xs text-ink-3">{t("privacy")}</p>
    </section>
  );
}
