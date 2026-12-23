// Integration tests for screen statistics (Stage 5 D; F34, F36) against the
// local Postgres. Run with: npm run test:db
// What they protect:
//   * a device adds counters only for itself, only through screen_stat_add();
//     late (> 7 days) and future counters are dropped; unknown ads still count;
//   * a kiosk QR scan counts only for an active kiosk and a published store;
//   * nobody writes or reads the table directly except staff reading it;
//   * the report adds up per day, ad (routes to the ad's own store), screen, store;
//   * review 2026-12-20: a device counts only ads of its own playlist (or its
//     background), only a kiosk reports kiosk touches and routes, and no hourly
//     hour of a screen goes past what a real screen can do, across all its ads
//     and stores (a stolen token cannot pump it).
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hourStart, type StatBucket } from "@/lib/screen-stats";
import { SUPERADMIN_ACCESS, accessFor } from "@/lib/permissions";
import { tashkentDay } from "@/lib/promotions";
import { prisma, withPublicDb, withScreenDb } from "./db";
import { getScreenStats, recordDeviceStats, recordKioskScan } from "./screen-stats";
import { createScreen } from "./screens";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 6);
const users = { boss: `tb-${run}`, viewer: `tv-${run}`, none: `tn-${run}` };
const boss = { userId: users.boss, access: SUPERADMIN_ACCESS };
const viewer = { userId: users.viewer, access: accessFor("staff", { screens: "view" }) };
const nobody = { userId: users.none, access: accessFor("staff", {}) };
const store = { id: randomUUID(), slug: `stat-${run}` };
const draft = { id: randomUUID(), slug: `stat-draft-${run}` };
const ad = randomUUID();
const otherAd = randomUUID();
const bgAd = randomUUID();
const playlist = randomUUID();

async function screen(name: string, kind: "kiosk" | "display") {
  const s = await createScreen(boss, { name: `${name} ${run}`, kind, orientation: "portrait", zoneKey: "" });
  if (!s.ok) throw new Error(JSON.stringify(s));
  // The screens guard lets only staff change a screen row: act as staff here.
  await owner.query("SELECT set_config('app.is_mall_staff', 'true', false)");
  await owner.query("UPDATE screens SET playlist_id = $2 WHERE id = $1", [s.id, playlist]);
  return s.id;
}

beforeAll(async () => {
  await owner.connect();
  for (const id of Object.values(users)) {
    await owner.query(`INSERT INTO users (id, name, email, role, updated_at) VALUES ($1, $1, $2, 'tenant', now())`, [id, `${id}@test.local`]);
  }
  await owner.query(`INSERT INTO stores (id, slug, name, status, updated_at) VALUES ($1, $2, $3, 'published', now()), ($4, $5, $3, 'draft', now())`, [
    store.id,
    store.slug,
    { uz: `Stat ${run}` },
    draft.id,
    draft.slug,
  ]);
  for (const [id, storeId] of [[ad, store.id], [otherAd, null], [bgAd, null]] as const) {
    await owner.query(
      `INSERT INTO ad_items (id, title, media_kind, media_file, media_bytes, orientation, store_id, updated_at) VALUES ($1, $2, 'image', $3, 1, 'portrait', $4, now())`,
      [id, `Stat ad ${run}`, `${id}.webp`, storeId],
    );
  }
  // The screens' playlist: `ad` in it, `bgAd` as its background, `otherAd` not.
  await owner.query(`INSERT INTO playlists (id, name, background_ad_id) VALUES ($1, $2, $3)`, [playlist, `Stat pl ${run}`, bgAd]);
  await owner.query(`INSERT INTO playlist_items (playlist_id, ad_item_id, position) VALUES ($1, $2, 0)`, [playlist, ad]);
});

afterAll(async () => {
  await owner.query("DELETE FROM screens WHERE name LIKE $1", [`% ${run}`]);
  await owner.query("DELETE FROM playlists WHERE id = $1", [playlist]);
  await owner.query("DELETE FROM ad_items WHERE id = ANY($1::uuid[])", [[ad, otherAd, bgAd]]);
  await owner.query("DELETE FROM stores WHERE id = ANY($1::uuid[])", [[store.id, draft.id]]);
  await owner.query("DELETE FROM users WHERE id = ANY($1::text[])", [Object.values(users)]);
  await owner.end();
  await prisma.$disconnect();
});

describe("screen statistics", () => {
  it("devices count for themselves; scans count for kiosks; the report adds up", async () => {
    const kiosk = await screen("Stat kiosk", "kiosk");
    const tv = await screen("Stat TV", "display");
    const now = new Date();
    const at = hourStart(now);
    const b = (kind: StatBucket["kind"], n: number, over: Partial<StatBucket> = {}): StatBucket => ({ kind, adId: ad, storeId: null, at, n, ...over });

    const counted = await recordDeviceStats(kiosk, [
      b("ad_shown", 5),
      b("kiosk_open", 2),
      b("route", 1, { storeId: store.id }), // from the ad to its own store
      b("route", 1, { adId: otherAd, storeId: store.id }), // an ad not on this screen: counted without it
      b("ad_shown", 4, { adId: randomUUID() }), // an ad deleted meanwhile: counted without it
      b("ad_shown", 9, { at: new Date(now.getTime() - 8 * 86_400_000).toISOString() }), // too late
      b("ad_shown", 9, { at: new Date(now.getTime() + 86_400_000).toISOString() }), // the future
    ]);
    expect(counted).toBe(5);
    expect(await recordDeviceStats(kiosk, [b("ad_shown", 1)])).toBe(1); // same bucket: +1
    expect(await recordDeviceStats(tv, [b("ad_shown", 10)])).toBe(1);
    expect(await recordDeviceStats(tv, [b("kiosk_open", 3), b("route", 1, { storeId: store.id })])).toBe(0); // not a kiosk

    expect(await recordKioskScan(kiosk, store.slug)).toBe(true);
    expect(await recordKioskScan(kiosk, store.slug)).toBe(true);
    expect(await recordKioskScan(tv, store.slug)).toBe(false); // not a kiosk
    expect(await recordKioskScan(kiosk, draft.slug)).toBe(false); // not published
    expect(await recordKioskScan(randomUUID(), store.slug)).toBe(false);

    // Nobody writes the table directly, a device does not read it, and the function needs a device.
    await expect(withScreenDb(kiosk, (tx) => tx.screenStat.create({ data: { key: `x${run}`, day: new Date(), hour: 1, screenId: kiosk, kind: "ad_shown", count: 99 } }))).rejects.toThrow();
    expect(await withScreenDb(kiosk, (tx) => tx.screenStat.count())).toBe(0);
    await expect(withPublicDb((tx) => tx.$queryRaw`SELECT screen_stat_add('ad_shown', NULL, NULL, now(), 1)`)).rejects.toThrow();
    await expect(withScreenDb(kiosk, (tx) => tx.$queryRaw`SELECT screen_stat_bump(${kiosk}::uuid, 'ad_shown', NULL, NULL, now(), 1)`)).rejects.toThrow();

    expect(await getScreenStats(nobody, 7)).toBeNull();
    const r = (await getScreenStats(viewer, 7, now))!;
    const today = r.byDay.find((d) => d.day === tashkentDay(now))!;
    expect(today.counts.qr_scan).toBeGreaterThanOrEqual(2);
    // 6 on the kiosk + 10 on the TV
    expect(r.ads.find((a) => a.id === ad)).toEqual({ id: ad, title: `Stat ad ${run}`, shown: 16, opens: 2, routesToStore: 1, hasStore: true });
    expect(r.ads.find((a) => a.id === otherAd)).toBeUndefined(); // routed but never shown or opened
    expect(r.screens.find((s) => s.id === kiosk)?.counts).toEqual({ ad_shown: 10, kiosk_open: 2, route: 2, qr_scan: 2 });
    expect(r.screens.find((s) => s.id === tv)?.counts).toEqual({ ad_shown: 10, kiosk_open: 0, route: 0, qr_scan: 0 });
    expect(r.stores.find((s) => s.id === store.id)).toMatchObject({ routes: 2, scans: 2 });
  });

  it("a device cannot pump other ads or past what a screen can show", async () => {
    const tv = await screen("Stat pump", "display");
    const at = hourStart(new Date(Date.now() - 3_600_000));
    const b = (adId: string, n: number): StatBucket => ({ kind: "ad_shown", adId, storeId: null, at, n });
    expect(await recordDeviceStats(tv, [b(bgAd, 5), b(otherAd, 1200), b(ad, 1200), b(ad, 1200)])).toBe(4);
    const rows = await owner.query<{ ad: string | null; count: number }>(
      "SELECT ad_item_id AS ad, count FROM screen_stats WHERE screen_id = $1 ORDER BY count, ad_item_id NULLS FIRST",
      [tv],
    );
    // otherAd -> no ad; the background ad counts; the screen's hour stops at 1200 in all
    // (not 1200 per ad: one bucket per ad would let a stolen token multiply it).
    expect(rows.rows).toEqual([
      { ad: bgAd, count: 5 },
      { ad: null, count: 1195 },
    ]);
    // The next hour has its own ceiling.
    const next = hourStart(new Date());
    expect(await recordDeviceStats(tv, [{ kind: "ad_shown", adId: ad, storeId: null, at: next, n: 7 }])).toBe(1);
    const hours = await owner.query<{ total: number }>("SELECT sum(count)::int AS total FROM screen_stats WHERE screen_id = $1 GROUP BY day, hour ORDER BY day, hour", [tv]);
    expect(hours.rows.map((r) => r.total)).toEqual([1200, 7]);
    await expect(withScreenDb(tv, (tx) => tx.$queryRaw`SELECT screen_stat_add('ad_shown', NULL, NULL, now(), 1201)`)).rejects.toThrow();
    // Only the app role may call the entry functions.
    const grants = await owner.query<{ f: string; pub: boolean }>(
      "SELECT p.proname AS f, has_function_privilege('public', p.oid, 'EXECUTE') AS pub FROM pg_proc p WHERE p.proname IN ('screen_stat_add', 'kiosk_qr_scan')",
    );
    expect(grants.rows.every((g) => !g.pub)).toBe(true);
  });
});
