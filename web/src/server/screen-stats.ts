import "server-only";
// Screen and kiosk statistics (Stage 5 D; PRD F34, F36, F12).
//   device:  reports hourly counters it collected (ads shown, kiosk opens,
//            routes) through screen_stat_add(), which uses its own screen id;
//   phone:   a scan of a kiosk's route QR is one call of kiosk_qr_scan();
//   staff:   the "screens" section reads the report.
import { tashkentDay } from "@/lib/promotions";
import { canScreens } from "@/lib/permissions";
import type { LocalizedText } from "@/lib/catalog";
import type { ScreenKind } from "@/lib/screens";
import type { StatBucket, StatKind } from "@/lib/screen-stats";
import type { Actor } from "./catalog";
import { withDbContext, withPublicDb, withScreenDb } from "./db";

/** Stores the device's buckets; returns how many were counted (late or future ones are dropped). */
export async function recordDeviceStats(screenId: string, buckets: readonly StatBucket[]): Promise<number> {
  if (!buckets.length) return 0;
  return withScreenDb(screenId, async (tx) => {
    let counted = 0;
    for (const b of buckets) {
      const r = await tx.$queryRaw<{ ok: boolean }[]>`SELECT screen_stat_add(${b.kind}, ${b.adId}::uuid, ${b.storeId}::uuid, ${b.at}::timestamptz, ${b.n}::int) AS ok`;
      if (r[0]?.ok) counted++;
    }
    return counted;
  });
}

/** One scan of a kiosk route QR; false for an unknown kiosk or store. */
export async function recordKioskScan(screenId: string, storeSlug: string): Promise<boolean> {
  const r = await withPublicDb((tx) => tx.$queryRaw<{ ok: boolean }[]>`SELECT kiosk_qr_scan(${screenId}::uuid, ${storeSlug}) AS ok`);
  return r[0]?.ok === true;
}

// ----------------------------------------------------------------- report

type Counts = Record<StatKind, number>;
const zero = (): Counts => ({ ad_shown: 0, kiosk_open: 0, route: 0, qr_scan: 0 });

export type StatsReport = {
  days: number;
  from: string;
  to: string;
  totals: Counts;
  byDay: { day: string; counts: Counts }[];
  /** Per ad: shown, kiosk opened while it was on, routes from it to its own store. */
  ads: { id: string; title: string; shown: number; opens: number; routesToStore: number; hasStore: boolean }[];
  screens: { id: string; name: string; kind: ScreenKind; counts: Counts; lastSeenAt: Date | null }[];
  stores: { id: string; name: LocalizedText; routes: number; scans: number }[];
};

export const STAT_PERIODS = [7, 30, 90] as const;

/** The last `days` Tashkent days, today included. */
export async function getScreenStats(a: Actor, days: number, now = new Date()): Promise<StatsReport | null> {
  if (!canScreens(a.access, "view")) return null;
  const period = (STAT_PERIODS as readonly number[]).includes(days) ? days : 7;
  const to = tashkentDay(now);
  const from = tashkentDay(new Date(now.getTime() - (period - 1) * 86_400_000));
  const since = new Date(`${from}T00:00:00Z`);
  return withDbContext({ userId: a.userId, storeIds: [], isMallStaff: true }, async (tx) => {
    const where = { day: { gte: since } };
    const [byDay, byAd, adRoutes, byScreen, byStore] = await Promise.all([
      tx.screenStat.groupBy({ by: ["day", "kind"], where, _sum: { count: true } }),
      tx.screenStat.groupBy({ by: ["adItemId", "kind"], where: { ...where, adItemId: { not: null } }, _sum: { count: true } }),
      tx.screenStat.groupBy({ by: ["adItemId", "storeId"], where: { ...where, kind: "route", adItemId: { not: null } }, _sum: { count: true } }),
      tx.screenStat.groupBy({ by: ["screenId", "kind"], where, _sum: { count: true } }),
      tx.screenStat.groupBy({ by: ["storeId", "kind"], where: { ...where, storeId: { not: null }, kind: { in: ["route", "qr_scan"] } }, _sum: { count: true } }),
    ]);
    const n = (r: { _sum: { count: number | null } }) => r._sum.count ?? 0;

    const totals = zero();
    const days = new Map<string, Counts>();
    for (const r of byDay) {
      const day = r.day.toISOString().slice(0, 10);
      const c = days.get(day) ?? zero();
      c[r.kind as StatKind] += n(r);
      totals[r.kind as StatKind] += n(r);
      days.set(day, c);
    }

    const adIds = [...new Set(byAd.map((r) => r.adItemId!))];
    const adRows = adIds.length ? await tx.adItem.findMany({ where: { id: { in: adIds } }, select: { id: true, title: true, storeId: true } }) : [];
    const adInfo = new Map(adRows.map((r) => [r.id, r]));
    const ads = new Map<string, StatsReport["ads"][number]>();
    for (const r of byAd) {
      const info = adInfo.get(r.adItemId!);
      if (!info || (r.kind !== "ad_shown" && r.kind !== "kiosk_open")) continue;
      const row = ads.get(info.id) ?? { id: info.id, title: info.title, shown: 0, opens: 0, routesToStore: 0, hasStore: Boolean(info.storeId) };
      if (r.kind === "ad_shown") row.shown += n(r);
      if (r.kind === "kiosk_open") row.opens += n(r);
      ads.set(info.id, row);
    }
    for (const r of adRoutes) {
      const info = adInfo.get(r.adItemId!);
      const row = info && ads.get(info.id);
      if (row && info.storeId && r.storeId === info.storeId) row.routesToStore += n(r);
    }

    const screenRows = await tx.screen.findMany({ select: { id: true, name: true, kind: true, lastSeenAt: true }, orderBy: { name: "asc" } });
    const perScreen = new Map<string, Counts>();
    for (const r of byScreen) {
      const c = perScreen.get(r.screenId) ?? zero();
      c[r.kind as StatKind] += n(r);
      perScreen.set(r.screenId, c);
    }

    const storeIds = [...new Set(byStore.map((r) => r.storeId!))];
    const storeRows = storeIds.length ? await tx.store.findMany({ where: { id: { in: storeIds } }, select: { id: true, name: true } }) : [];
    const stores = new Map(storeRows.map((s) => [s.id, { id: s.id, name: s.name as LocalizedText, routes: 0, scans: 0 }]));
    for (const r of byStore) {
      const row = stores.get(r.storeId!);
      if (!row) continue;
      if (r.kind === "route") row.routes += n(r);
      else row.scans += n(r);
    }

    return {
      days: period,
      from,
      to,
      totals,
      byDay: [...days.entries()].sort(([x], [y]) => (x < y ? 1 : -1)).map(([day, counts]) => ({ day, counts })),
      ads: [...ads.values()].sort((x, y) => y.shown - x.shown),
      screens: screenRows.map((s) => ({ id: s.id, name: s.name, kind: s.kind as ScreenKind, counts: perScreen.get(s.id) ?? zero(), lastSeenAt: s.lastSeenAt })),
      stores: [...stores.values()].sort((x, y) => y.routes + y.scans - (x.routes + x.scans)),
    };
  });
}
