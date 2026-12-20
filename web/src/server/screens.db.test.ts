// Integration tests for screens (Stage 5 A; PRD F34) against the local Postgres.
// Run with: npm run test:db
// What they protect:
//   * only the superadmin adds and pairs devices; a "screens" viewer only reads;
//   * a pairing code works once, for 15 minutes, and only for an active screen;
//   * a revoked token or a switched-off screen opens nothing (Stage 5 done criterion);
//   * a device sees only its own screen row and can only report that it is alive.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SUPERADMIN_ACCESS, accessFor } from "@/lib/permissions";
import { prisma, withScreenDb } from "./db";
import { createScreen, listScreens, newPairingCode, pairDevice, revokeScreenDevices, screenForToken, setScreenActive } from "./screens";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 6);
const users = { boss: `sb-${run}`, viewer: `sv-${run}` };
const boss = { userId: users.boss, access: SUPERADMIN_ACCESS };
const viewer = { userId: users.viewer, access: accessFor("staff", { screens: "edit" }) };
const form = (name: string, over: Record<string, unknown> = {}) => ({ name: `${name} ${run}`, kind: "display", orientation: "landscape", zoneKey: "", ...over });

async function pairedScreen(name: string) {
  const s = await createScreen(boss, form(name));
  const id = s.ok ? s.id : "";
  const code = await newPairingCode(boss, id);
  const pair = await pairDevice(code.ok ? code.code : "");
  return { id, token: pair.ok ? pair.token : "" };
}

beforeAll(async () => {
  await owner.connect();
  for (const id of Object.values(users)) {
    await owner.query(`INSERT INTO users (id, name, email, role, updated_at) VALUES ($1, $1, $2, 'tenant', now())`, [id, `${id}@test.local`]);
  }
});

afterAll(async () => {
  await owner.query("DELETE FROM screens WHERE name LIKE $1", [`% ${run}`]);
  await owner.query("DELETE FROM users WHERE id = ANY($1::text[])", [Object.values(users)]);
  await owner.end();
  await prisma.$disconnect();
});

describe("screens: admin", () => {
  it("the superadmin adds a screen; a screens editor sees it but cannot add or pair", async () => {
    const s = await createScreen(boss, form("Atrium"));
    expect(s.ok).toBe(true);
    const id = s.ok ? s.id : "";
    expect(await createScreen(viewer, form("X"))).toEqual({ ok: false, errors: { _form: "forbidden" } });
    expect(await newPairingCode(viewer, id)).toEqual({ ok: false, errors: { _form: "forbidden" } });
    expect((await listScreens(viewer))?.find((x) => x.id === id)).toMatchObject({ state: "unpaired", devices: 0 });
  });
});

describe("screens: pairing", () => {
  it("a code pairs one device once; the token opens the screen", async () => {
    const s = await createScreen(boss, form("Kiosk"));
    const id = s.ok ? s.id : "";
    const code = await newPairingCode(boss, id);
    expect(code.ok && code.code).toMatch(/^\d{8}$/);
    const digits = code.ok ? code.code : "";
    const pair = await pairDevice(`${digits.slice(0, 4)} ${digits.slice(4)}`);
    expect(pair).toMatchObject({ ok: true, screenId: id });
    expect(await pairDevice(digits)).toEqual({ ok: false, error: "codeInvalid" });
    const screen = await screenForToken(pair.ok ? pair.token : "");
    expect(screen).toMatchObject({ id, kind: "display" });
    expect((await listScreens(boss))?.find((x) => x.id === id)).toMatchObject({ state: "online", devices: 1 });
  });

  it("an expired code, or a new code made after it, does not pair", async () => {
    const s = await createScreen(boss, form("Lift"));
    const id = s.ok ? s.id : "";
    const old = await newPairingCode(boss, id, new Date(Date.now() - 16 * 60_000));
    expect(await pairDevice(old.ok ? old.code : "")).toEqual({ ok: false, error: "codeInvalid" });
    const first = await newPairingCode(boss, id);
    await newPairingCode(boss, id); // replaces the first
    expect(await pairDevice(first.ok ? first.code : "")).toEqual({ ok: false, error: "codeInvalid" });
  });

  it("a revoked token or a switched-off screen opens nothing", async () => {
    const a = await pairedScreen("Revoke");
    expect(await screenForToken(a.token)).not.toBeNull();
    expect((await revokeScreenDevices(boss, a.id)).ok).toBe(true);
    expect(await screenForToken(a.token)).toBeNull();

    const b = await pairedScreen("Off");
    expect((await setScreenActive(boss, b.id, false)).ok).toBe(true);
    expect(await screenForToken(b.token)).toBeNull();
    // A switched-off screen cannot get a new code either.
    expect(await newPairingCode(boss, b.id)).toEqual({ ok: false, errors: { _form: "notFound" } });
    // Switching it on again does not bring the old token back (review 2026-12-20).
    expect((await setScreenActive(boss, b.id, true)).ok).toBe(true);
    expect(await screenForToken(b.token)).toBeNull();
    expect(await screenForToken("x".repeat(43))).toBeNull();
  });
});

describe("screens: device rights in the database", () => {
  it("a device sees only its own row and may only move its 'last seen' clock", async () => {
    const a = await pairedScreen("Own");
    const b = await pairedScreen("Other");
    const seen = await withScreenDb(a.id, (tx) => tx.screen.findMany({ where: { name: { endsWith: run } }, select: { id: true } }));
    expect(seen.map((x) => x.id)).toEqual([a.id]);
    await expect(withScreenDb(a.id, (tx) => tx.screen.update({ where: { id: a.id }, data: { name: "Hacked" } }))).rejects.toThrow(/only reports that it is alive/);
    const other = await withScreenDb(a.id, (tx) => tx.screen.updateMany({ where: { id: b.id }, data: { lastSeenAt: new Date() } }));
    expect(other.count).toBe(0);
  });
});
