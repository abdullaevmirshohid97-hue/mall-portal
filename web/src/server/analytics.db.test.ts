// Integration tests for site and bot analytics (Stage 7 A; F12) against the
// local Postgres. Run with: npm run test:db
// What they protect:
//   * events go in only through site_stat_add(): the app role cannot write or
//     (without the mall-staff context) read the table;
//   * a store event counts only for a published store; bad kinds and sources
//     are refused, a term is stored lower-case and cut;
//   * an hourly bucket stops at its ceiling, and past the daily number of
//     distinct terms a new term is counted without its text;
//   * past the daily number of new buckets (review of PR #7), an event that
//     would open one is counted in a coarse bucket, so the table stays bounded;
//   * the report needs the "analytics" section and adds up per store, term, source.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SUPERADMIN_ACCESS, accessFor } from "@/lib/permissions";
import { tashkentDay } from "@/lib/promotions";
import { prisma, withPublicDb } from "./db";
import { getSiteStats, recordSiteEvent } from "./analytics";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 6);
const boss = { userId: `ab-${run}`, access: SUPERADMIN_ACCESS };
const analyst = { userId: `aa-${run}`, access: accessFor("staff", { analytics: "view" }) };
const screensOnly = { userId: `as-${run}`, access: accessFor("staff", { screens: "edit" }) };
const store = { id: randomUUID(), slug: `an-${run}` };
const draft = { id: randomUUID(), slug: `an-draft-${run}` };
const term = `krossovka ${run}`;

beforeAll(async () => {
  await owner.connect();
  await owner.query(`INSERT INTO stores (id, slug, name, status, updated_at) VALUES ($1, $2, $3, 'published', now()), ($4, $5, $3, 'draft', now())`, [
    store.id,
    store.slug,
    { uz: `Analitika ${run}` },
    draft.id,
    draft.slug,
  ]);
});

afterAll(async () => {
  await owner.query("DELETE FROM site_stats WHERE term LIKE $1", [`%${run}%`]);
  await owner.query("DELETE FROM site_stat_terms WHERE term LIKE $1", [`%${run}%`]);
  await owner.query("DELETE FROM stores WHERE id = ANY($1::uuid[])", [[store.id, draft.id]]);
  await owner.end();
  await prisma.$disconnect();
});

const today = () => tashkentDay(new Date());

describe("site analytics", () => {
  it("counts store events for published stores only; refuses bad kinds and sources", async () => {
    expect(await recordSiteEvent({ kind: "store_view", source: "qr", store: store.slug, term: null })).toBe(true);
    expect(await recordSiteEvent({ kind: "contact_phone", source: "direct", store: store.slug, term: null })).toBe(true);
    expect(await recordSiteEvent({ kind: "contact_route", source: "bot", store: store.slug, term: null })).toBe(true);
    expect(await recordSiteEvent({ kind: "store_view", source: "direct", store: draft.slug, term: null })).toBe(false);
    expect(await recordSiteEvent({ kind: "store_view", source: "direct", store: "no-such-store", term: null })).toBe(false);
    expect(await recordSiteEvent({ kind: "store_view", source: "direct", store: null, term: null })).toBe(false);
    const raw = (kind: string, source: string) =>
      withPublicDb((tx) => tx.$queryRaw<{ ok: boolean }[]>`SELECT site_stat_add(${kind}, ${source}, NULL, NULL) AS ok`);
    expect((await raw("drop_table", "direct"))[0]!.ok).toBe(false);
    expect((await raw("page_view", "utm-made-up"))[0]!.ok).toBe(false);
    const { rows } = await owner.query("SELECT kind, source, count FROM site_stats WHERE store_id = $1 ORDER BY kind", [store.id]);
    expect(rows).toEqual([
      { kind: "contact_phone", source: "direct", count: 1 },
      { kind: "contact_route", source: "bot", count: 1 },
      { kind: "store_view", source: "qr", count: 1 },
    ]);
  });

  it("the app role cannot write the table, and reads nothing without the staff context", async () => {
    await expect(withPublicDb((tx) => tx.$queryRaw`SELECT count(*) FROM site_stat_terms`)).rejects.toThrow();
    await expect(
      withPublicDb((tx) => tx.$executeRaw`INSERT INTO site_stats (key, day, hour, kind, source, count) VALUES ('x', now(), 0, 'page_view', 'direct', 999)`),
    ).rejects.toThrow();
    await expect(withPublicDb((tx) => tx.$executeRaw`UPDATE site_stats SET count = 0`)).resolves.toBe(0);
    expect(await withPublicDb((tx) => tx.siteStat.count())).toBe(0);
  });

  it("stores terms lower-case; an hourly bucket stops at its ceiling", async () => {
    expect(await recordSiteEvent({ kind: "search", source: "direct", store: null, term: term.toUpperCase() })).toBe(true);
    const { rows } = await owner.query("SELECT key, count FROM site_stats WHERE term = $1 AND kind = 'search'", [term]);
    expect(rows).toHaveLength(1);
    await owner.query("UPDATE site_stats SET count = 1999 WHERE key = $1", [rows[0].key]);
    await recordSiteEvent({ kind: "search", source: "direct", store: null, term });
    await recordSiteEvent({ kind: "search", source: "direct", store: null, term });
    const after = await owner.query("SELECT count FROM site_stats WHERE key = $1", [rows[0].key]);
    expect(after.rows[0].count).toBe(2000);
    await owner.query("UPDATE site_stats SET count = 2 WHERE key = $1", [rows[0].key]);
  });

  it("past the daily number of distinct terms, a new term is counted without its text", async () => {
    const d = today();
    await owner.query(`INSERT INTO site_stat_terms (day, term) SELECT $2::date, 'cap-' || $1 || '-' || g FROM generate_series(1, 3000) g`, [run, d]);
    expect(await recordSiteEvent({ kind: "search_empty", source: "direct", store: null, term: `new ${run}` })).toBe(true);
    const { rows } = await owner.query("SELECT count(*)::int AS n FROM site_stats WHERE term = $1", [`new ${run}`]);
    expect(rows[0].n).toBe(0);
    // A term already seen today still counts by name.
    expect(await recordSiteEvent({ kind: "search", source: "direct", store: null, term })).toBe(true);
    const seen = await owner.query("SELECT sum(count)::int AS n FROM site_stats WHERE term = $1", [term]);
    expect(seen.rows[0].n).toBe(3);
    await owner.query("DELETE FROM site_stat_terms WHERE term LIKE $1", [`cap-${run}-%`]);
    // Take back the one "other terms" count this test added (the dev report stays true).
    await owner.query(
      `UPDATE site_stats SET count = count - 1 WHERE key = (SELECT key FROM site_stats WHERE day = $1::date AND kind = 'search_empty' AND source = 'direct' AND term IS NULL AND store_id IS NULL ORDER BY hour DESC LIMIT 1)`,
      [d],
    );
    await owner.query("DELETE FROM site_stats WHERE count = 0 AND term IS NULL");
  });

  it("past the daily bucket budget, a new bucket is folded into a coarse one (PR #7 review)", async () => {
    const d = today();
    const before = await owner.query("SELECT buckets FROM site_stat_days WHERE day = $1::date", [d]);
    const cap = (await owner.query("SELECT site_stat_bucket_cap() AS n")).rows[0].n as number;
    await owner.query("INSERT INTO site_stat_days (day, buckets) VALUES ($1::date, $2) ON CONFLICT (day) DO UPDATE SET buckets = $2", [d, cap]);
    const rowsToday = async () => (await owner.query("SELECT count(*)::int AS n FROM site_stats WHERE day = $1::date", [d])).rows[0].n as number;
    try {
      // A bucket that already exists keeps counting by name.
      expect(await recordSiteEvent({ kind: "search", source: "direct", store: null, term })).toBe(true);
      expect((await owner.query("SELECT sum(count)::int AS n FROM site_stats WHERE term = $1", [term])).rows[0].n).toBe(4);
      // New terms, sources and stores open no new rows: they land in "other" for the hour and kind.
      const start = await rowsToday();
      for (let i = 0; i < 20; i++) {
        expect(await recordSiteEvent({ kind: "search", source: "instagram", store: null, term: `flood ${run} ${i}` })).toBe(true);
      }
      expect(await recordSiteEvent({ kind: "store_view", source: "maps", store: store.slug, term: null })).toBe(true);
      expect((await rowsToday()) - start).toBeLessThanOrEqual(2); // at most the two coarse rows
      const coarse = await owner.query(
        "SELECT kind, sum(count)::int AS n FROM site_stats WHERE day = $1::date AND source = 'other' AND term IS NULL AND store_id IS NULL AND kind IN ('search', 'store_view') GROUP BY kind ORDER BY kind",
        [d],
      );
      expect(coarse.rows.find((r) => r.kind === "search")!.n).toBeGreaterThanOrEqual(20);
      expect(coarse.rows.find((r) => r.kind === "store_view")!.n).toBeGreaterThanOrEqual(1);
      expect((await owner.query("SELECT count(*)::int AS n FROM site_stats WHERE term LIKE $1", [`flood ${run}%`])).rows[0].n).toBe(0);
      // The app role cannot read or reset the budget.
      await expect(withPublicDb((tx) => tx.$executeRaw`UPDATE site_stat_days SET buckets = 0`)).rejects.toThrow();
    } finally {
      // Take back what this test added (the dev report stays true).
      await owner.query("DELETE FROM site_stats WHERE day = $1::date AND source = 'other' AND term IS NULL AND store_id IS NULL AND kind IN ('search', 'store_view')", [d]);
      await owner.query("UPDATE site_stats SET count = count - 1 WHERE term = $1 AND kind = 'search' AND count > 1", [term]);
      if (before.rows.length) await owner.query("UPDATE site_stat_days SET buckets = $2 WHERE day = $1::date", [d, before.rows[0].buckets]);
      else await owner.query("DELETE FROM site_stat_days WHERE day = $1::date", [d]);
    }
  });

  it("a session DateStyle cannot split a bucket (review N1)", async () => {
    await withPublicDb(async (tx) => {
      await tx.$executeRawUnsafe("SET LOCAL DateStyle = 'SQL, DMY'");
      await tx.$queryRaw`SELECT site_stat_add('store_view', 'kiosk', ${store.slug}, NULL)`;
    });
    await recordSiteEvent({ kind: "store_view", source: "kiosk", store: store.slug, term: null });
    const { rows } = await owner.query("SELECT key, count FROM site_stats WHERE store_id = $1 AND source = 'kiosk'", [store.id]);
    expect(rows).toHaveLength(1);
    expect(rows[0].key).toMatch(/^\d{4}-\d{2}-\d{2}\|/);
    expect(rows[0].count).toBe(2);
    await owner.query("DELETE FROM site_stats WHERE store_id = $1 AND source = 'kiosk'", [store.id]);
  });

  it("the report needs the analytics section and adds up per store, term and source", async () => {
    expect(await getSiteStats(screensOnly, 7, "day")).toBeNull();
    const r = await getSiteStats(analyst, 7, "day");
    expect(r).not.toBeNull();
    expect(r!.days).toBe(7);
    expect(r!.series).toHaveLength(7);
    expect(r!.to).toBe(today());
    const row = r!.stores.find((s) => s.slug === store.slug);
    // The store may fall out of the top 20 on a busy dev database; check it when shown.
    if (row) expect(row).toMatchObject({ views: 1, phone: 1, route: 1, contacts: 2 });
    expect(r!.terms.find((x) => x.term === term)?.count).toBe(3);
    expect(r!.sources.find((s) => s.source === "qr")!.events).toBeGreaterThanOrEqual(1);
    const byWeek = await getSiteStats(boss, 30, "week");
    expect(byWeek!.group).toBe("week");
    const sum = (rows: { counts: { store_view: number } }[]) => rows.reduce((s, x) => s + x.counts.store_view, 0);
    expect(sum(byWeek!.series)).toBe(byWeek!.totals.store_view);
  });
});
