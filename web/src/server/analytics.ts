import "server-only";
// Site and bot analytics (Stage 7 A; PRD F12, F28).
//   site:  the browser tracker posts one event to /api/e, which calls recordSiteEvent();
//   bot:   the internal bot API counts searches, store cards and the promotions list;
//   staff: the "analytics" section reads the report.
// Every write goes through site_stat_add() (SECURITY DEFINER): it checks the
// kind, the source and the store, caps each hourly bucket and the number of
// distinct search terms per day.
import { tashkentDay } from "@/lib/promotions";
import { canAnalytics } from "@/lib/permissions";
import type { LocalizedText } from "@/lib/catalog";
import { contactsOf, groupSeries, pickGroup, pickPeriod, SOURCES, zeroCounts, type Counts, type Group, type SiteEvent, type SiteKind, type Source } from "@/lib/analytics";
import type { Actor } from "./catalog";
import { withDbContext, withPublicDb } from "./db";

/** Counts one event; false when the database refused it (unknown store, bad kind). */
export async function recordSiteEvent(e: SiteEvent): Promise<boolean> {
  const r = await withPublicDb((tx) => tx.$queryRaw<{ ok: boolean }[]>`SELECT site_stat_add(${e.kind}, ${e.source}, ${e.store}, ${e.term}) AS ok`);
  return r[0]?.ok === true;
}

/** For callers that must never fail because of analytics (the bot API). */
export async function recordQuietly(e: SiteEvent): Promise<void> {
  try {
    await recordSiteEvent(e);
  } catch (err) {
    console.error("analytics: event not counted", err instanceof Error ? err.message : err);
  }
}

export type SiteReport = {
  days: number;
  group: Group;
  from: string;
  to: string;
  totals: Counts;
  series: { bucket: string; counts: Counts }[];
  sources: { source: Source; events: number; pageViews: number }[];
  stores: { id: string; slug: string; name: LocalizedText; views: number; contacts: number; phone: number; telegram: number; route: number; bot: number }[];
  terms: { term: string | null; count: number }[];
  emptyTerms: { term: string | null; count: number }[];
};

const TOP = 20;

/** The last `days` Tashkent days, today included, grouped by day, week or month. */
export async function getSiteStats(a: Actor, days: unknown, group: unknown, now = new Date()): Promise<SiteReport | null> {
  if (!canAnalytics(a.access)) return null;
  const period = pickPeriod(days);
  const g = pickGroup(group);
  const to = tashkentDay(now);
  const from = tashkentDay(new Date(now.getTime() - (period - 1) * 86_400_000));
  const since = new Date(`${from}T00:00:00Z`);
  return withDbContext({ userId: a.userId, storeIds: [], isMallStaff: true }, async (tx) => {
    const where = { day: { gte: since } };
    // Top terms are sorted and cut in the database (review 2026-12-20): junk
    // terms must not all come back to Node.
    const topTerms = (kind: "search" | "search_empty") =>
      tx.siteStat.groupBy({ by: ["term"], where: { ...where, kind }, _sum: { count: true }, orderBy: [{ _sum: { count: "desc" } }, { term: "asc" }], take: TOP });
    const [byDay, bySource, byStore, terms, emptyTerms] = await Promise.all([
      tx.siteStat.groupBy({ by: ["day", "kind"], where, _sum: { count: true } }),
      tx.siteStat.groupBy({ by: ["source", "kind"], where, _sum: { count: true } }),
      tx.siteStat.groupBy({ by: ["storeId", "kind"], where: { ...where, storeId: { not: null } }, _sum: { count: true } }),
      topTerms("search"),
      topTerms("search_empty"),
    ]);
    const n = (r: { _sum: { count: number | null } }) => r._sum.count ?? 0;

    const totals = zeroCounts();
    const daily = new Map<string, Counts>();
    for (const r of byDay) {
      const day = r.day.toISOString().slice(0, 10);
      const c = daily.get(day) ?? zeroCounts();
      c[r.kind as SiteKind] += n(r);
      totals[r.kind as SiteKind] += n(r);
      daily.set(day, c);
    }

    const src = new Map<Source, { events: number; pageViews: number }>();
    for (const r of bySource) {
      const row = src.get(r.source as Source) ?? { events: 0, pageViews: 0 };
      row.events += n(r);
      if (r.kind === "page_view") row.pageViews += n(r);
      src.set(r.source as Source, row);
    }
    const sources = SOURCES.filter((s) => src.has(s))
      .map((source) => ({ source, ...src.get(source)! }))
      .sort((x, y) => y.events - x.events);

    const perStore = new Map<string, Counts>();
    for (const r of byStore) {
      const c = perStore.get(r.storeId!) ?? zeroCounts();
      c[r.kind as SiteKind] += n(r);
      perStore.set(r.storeId!, c);
    }
    const storeRows = perStore.size
      ? await tx.store.findMany({ where: { id: { in: [...perStore.keys()] } }, select: { id: true, slug: true, name: true } })
      : [];
    const stores = storeRows
      .map((s) => {
        const c = perStore.get(s.id)!;
        return {
          id: s.id,
          slug: s.slug,
          name: s.name as LocalizedText,
          views: c.store_view,
          contacts: contactsOf(c),
          phone: c.contact_phone,
          telegram: c.contact_telegram,
          route: c.contact_route,
          bot: c.contact_bot,
        };
      })
      .sort((x, y) => y.views - x.views || y.contacts - x.contacts)
      .slice(0, TOP);

    const top = (rows: { term: string | null; _sum: { count: number | null } }[]) => rows.map((r) => ({ term: r.term, count: n(r) }));

    return {
      days: period,
      group: g,
      from,
      to,
      totals,
      series: groupSeries(daily, from, to, g),
      sources,
      stores,
      terms: top(terms),
      emptyTerms: top(emptyTerms),
    };
  });
}

