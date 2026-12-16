// Integration tests for QR points (Stage 4 C-D; PRD F15a, F19) against the local
// Postgres. Run with: npm run test:db
// What they protect:
//   * only the map section may create or change stickers; the analyst only reads;
//   * the printed code never changes and is unique;
//   * the public (no session) resolves only active points and may add a scan,
//     but cannot read scans or count on a switched-off sticker;
//   * counters split by channel and by Tashkent day.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BUILTIN_ROLES, accessFor } from "@/lib/permissions";
import { tashkentDay } from "@/lib/promotions";
import { prisma, withPublicDb } from "./db";
import { createQrPoint, getQrPoint, listQrPoints, qrZones, recordScan, resolveQr, setQrPointActive, updateQrPoint } from "./qr";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 6).toLowerCase();
const users = { editor: `qe-${run}`, analyst: `qa-${run}` };
const editor = { userId: users.editor, access: accessFor("staff", BUILTIN_ROLES.content_manager) };
const analyst = { userId: users.analyst, access: accessFor("staff", BUILTIN_ROLES.analyst) };
const form = (code: string, over: Record<string, unknown> = {}) => ({ code, zoneKey: "", label: { uz: `Kirish ${run}` }, target: "site", ...over });

beforeAll(async () => {
  await owner.connect();
  for (const id of Object.values(users)) {
    await owner.query(`INSERT INTO users (id, name, email, role, updated_at) VALUES ($1, $1, $2, 'tenant', now())`, [id, `${id}@test.local`]);
  }
});

afterAll(async () => {
  await owner.query("SELECT set_config('app.is_mall_staff', 'true', false)");
  await owner.query("DELETE FROM qr_scans WHERE point_id IN (SELECT id FROM qr_points WHERE code LIKE $1)", [`%${run}%`]);
  await owner.query("DELETE FROM qr_points WHERE code LIKE $1", [`%${run}%`]);
  await owner.query("DELETE FROM users WHERE id = ANY($1::text[])", [Object.values(users)]);
  await owner.end();
  await prisma.$disconnect();
});

describe("QR points: admin", () => {
  it("the map editor creates a sticker; the analyst may not", async () => {
    const r = await createQrPoint(editor, form(`Kirish-${run}`));
    expect(r.ok).toBe(true);
    expect(await createQrPoint(analyst, form(`x-${run}`))).toEqual({ ok: false, errors: { _form: "forbidden" } });
    const list = await listQrPoints(analyst);
    expect(list?.find((p) => p.code === `kirish-${run}`)).toMatchObject({ target: "site", active: true, zoneOnMap: true });
  });

  it("one code per sticker, and the code never changes", async () => {
    await createQrPoint(editor, form(`same-${run}`));
    expect(await createQrPoint(editor, form(`same-${run}`))).toEqual({ ok: false, errors: { code: "qrCodeTaken" } });
    const id = (await resolveQr(`same-${run}`))!.id;
    await owner.query("SELECT set_config('app.is_mall_staff', 'true', false)");
    await expect(owner.query("UPDATE qr_points SET code = $1 WHERE id = $2", [`other-${run}`, id])).rejects.toThrow(/cannot change/);
    // The edit form cannot change it either: the stored code is kept.
    expect(await updateQrPoint(editor, id, form(`other-${run}`, { target: "choice" }))).toEqual({ ok: true, id });
    expect(await resolveQr(`same-${run}`)).toMatchObject({ id, target: "choice" });
  });

  it("a zone must be a qr/entrance zone of the published map", async () => {
    expect(await createQrPoint(editor, form(`zone-${run}`, { zoneKey: "no-such-zone" }))).toEqual({ ok: false, errors: { zoneKey: "invalid" } });
    const zones = await qrZones();
    if (zones.length) {
      const r = await createQrPoint(editor, form(`zoned-${run}`, { zoneKey: zones[0].key }));
      expect(r.ok).toBe(true);
      expect((await resolveQr(`zoned-${run}`))?.zoneKey).toBe(zones[0].key);
    }
  });
});

describe("QR points: public scans", () => {
  it("counts scans per channel and per Tashkent day", async () => {
    await createQrPoint(editor, form(`count-${run}`));
    const p = (await resolveQr(`COUNT-${run}`))!;
    await recordScan(p.id, "site");
    await recordScan(p.id, "site");
    await recordScan(p.id, "bot");
    const d = (await getQrPoint(analyst, p.id))!;
    expect(d.point.site).toMatchObject({ today: 2, week: 2, month: 2, total: 2 });
    expect(d.point.bot.total).toBe(1);
    expect(d.days).toHaveLength(30);
    expect(d.days.at(-1)).toEqual({ day: tashkentDay(new Date()), site: 2, bot: 1 });
  });

  it("the public cannot read scans and cannot scan a switched-off sticker", async () => {
    await createQrPoint(editor, form(`off-${run}`));
    const p = (await resolveQr(`off-${run}`))!;
    await recordScan(p.id, "site");
    expect(await withPublicDb((tx) => tx.qrScan.count({ where: { pointId: p.id } }))).toBe(0);
    expect((await setQrPointActive(editor, p.id, false)).ok).toBe(true);
    expect(await resolveQr(`off-${run}`)).toBeNull();
    await expect(recordScan(p.id, "site")).rejects.toThrow();
    const d = await getQrPoint(editor, p.id);
    expect(d?.point.site.total).toBe(1);
  });

  it("scans are a log: never edited", async () => {
    await owner.query("SELECT set_config('app.is_mall_staff', 'true', false)");
    const { rows } = await owner.query("SELECT s.id FROM qr_scans s JOIN qr_points p ON p.id = s.point_id WHERE p.code = $1 LIMIT 1", [`count-${run}`]);
    await expect(owner.query("UPDATE qr_scans SET channel = 'bot' WHERE id = $1", [rows[0].id])).rejects.toThrow(/not changed/);
  });
});
