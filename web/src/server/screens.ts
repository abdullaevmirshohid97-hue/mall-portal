import "server-only";
// Screens and kiosks (Stage 5 A; PRD F34, F35; ARCHITECTURE 1.1).
//   admin:  anyone with the "screens" section sees the list; adding, pairing and
//           unpairing a device is the superadmin's (canScreens "devices");
//   device: trades a one-time code for a token, then identifies with it.
// Codes and tokens are random and stored only as SHA-256 hashes, like invite links.
import { createHash, randomBytes } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import type { FieldErrors } from "@/lib/catalog";
import { canScreens } from "@/lib/permissions";
import {
  normalizePairingCode,
  PAIRING_TTL_MS,
  pairingCodeFrom,
  parseScreenInput,
  SCREEN_TOKEN,
  screenState,
  type Orientation,
  type ScreenKind,
  type ScreenState,
} from "@/lib/screens";
import type { Actor } from "./catalog";
import { prisma, withDbContext, withScreenDb } from "./db";
import { toPgUuid } from "./db-context";
import { qrZones } from "./qr";

export type ScreenResult = { ok: true; id: string } | { ok: false; errors: FieldErrors };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const fail = (errors: FieldErrors): ScreenResult => ({ ok: false, errors });
const FORBIDDEN = fail({ _form: "forbidden" });
const NOT_FOUND = fail({ _form: "notFound" });
const staffCtx = (a: Actor) => ({ userId: a.userId, storeIds: [], isMallStaff: true });
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
/** "last seen" is written at most once a minute per device. */
const SEEN_EVERY_MS = 60_000;

type Tx = Parameters<Parameters<typeof withDbContext>[1]>[0];

async function audit(tx: Tx, actorId: string, action: string, entityId: string, before: unknown, after: unknown) {
  await tx.auditLog.createMany({
    data: [
      {
        actorId,
        actorKind: "staff",
        action,
        entity: "screen",
        entityId,
        storeId: null,
        before: before === null ? Prisma.DbNull : json(before),
        after: after === null ? Prisma.DbNull : json(after),
      },
    ],
  });
}

// ------------------------------------------------------------------ admin

export type ScreenRecord = {
  id: string;
  name: string;
  kind: ScreenKind;
  orientation: Orientation;
  zoneKey: string | null;
  active: boolean;
  lastSeenAt: Date | null;
  devices: number;
  state: ScreenState;
  /** An open pairing code exists (its digits are shown only once, when made). */
  pairingOpenUntil: Date | null;
  playlistName: string | null;
};

export async function listScreens(a: Actor): Promise<ScreenRecord[] | null> {
  if (!canScreens(a.access, "view")) return null;
  const rows = await withDbContext(staffCtx(a), (tx) =>
    tx.screen.findMany({ orderBy: [{ active: "desc" }, { createdAt: "asc" }], include: { playlist: { select: { name: true } } } }),
  );
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const now = new Date();
  // Tokens and codes have no RLS (auth-like tables): read them with the plain client, by screen id.
  const [tokens, pairings] = await Promise.all([
    prisma.screenToken.groupBy({ by: ["screenId"], where: { screenId: { in: ids }, revokedAt: null }, _count: { _all: true } }),
    prisma.screenPairing.findMany({ where: { screenId: { in: ids }, usedAt: null, expiresAt: { gt: now } }, select: { screenId: true, expiresAt: true } }),
  ]);
  const devices = new Map(tokens.map((t) => [t.screenId, t._count._all]));
  const open = new Map(pairings.map((p) => [p.screenId, p.expiresAt]));
  return rows.map((r) => {
    const n = devices.get(r.id) ?? 0;
    return {
      id: r.id,
      name: r.name,
      kind: r.kind as ScreenKind,
      orientation: r.orientation as Orientation,
      zoneKey: r.zoneKey,
      active: r.active,
      lastSeenAt: r.lastSeenAt,
      devices: n,
      state: screenState({ active: r.active, paired: n > 0, lastSeenAt: r.lastSeenAt }, now),
      pairingOpenUntil: open.get(r.id) ?? null,
      playlistName: r.playlist?.name ?? null,
    };
  });
}

async function zoneKeys(): Promise<Set<string>> {
  return new Set((await qrZones()).map((z) => z.key));
}

export async function createScreen(a: Actor, raw: unknown): Promise<ScreenResult> {
  if (!canScreens(a.access, "devices")) return FORBIDDEN;
  const parsed = parseScreenInput(raw, await zoneKeys());
  if (!parsed.ok) return fail(parsed.errors);
  return withDbContext(staffCtx(a), async (tx) => {
    const row = await tx.screen.create({ data: { ...parsed.value, createdById: a.userId }, select: { id: true } });
    await audit(tx, a.userId, "screen.create", row.id, null, parsed.value);
    return { ok: true as const, id: row.id };
  });
}

export async function updateScreen(a: Actor, id: unknown, raw: unknown): Promise<ScreenResult> {
  if (!canScreens(a.access, "devices")) return FORBIDDEN;
  if (!isId(id)) return NOT_FOUND;
  const zones = await zoneKeys();
  return withDbContext(staffCtx(a), async (tx) => {
    const before = await tx.screen.findUnique({ where: { id }, select: { name: true, kind: true, orientation: true, zoneKey: true } });
    if (!before) return NOT_FOUND;
    if (before.zoneKey) zones.add(before.zoneKey);
    const parsed = parseScreenInput(raw, zones);
    if (!parsed.ok) return fail(parsed.errors);
    await tx.screen.update({ where: { id }, data: parsed.value, select: { id: true } });
    await audit(tx, a.userId, "screen.update", id, before, parsed.value);
    return { ok: true as const, id };
  });
}

/** Off: the device shows the pairing page until the screen is switched on again. */
export async function setScreenActive(a: Actor, id: unknown, active: boolean): Promise<ScreenResult> {
  if (!canScreens(a.access, "devices")) return FORBIDDEN;
  if (!isId(id)) return NOT_FOUND;
  const r: ScreenResult = await withDbContext(staffCtx(a), async (tx) => {
    const s = await tx.screen.findUnique({ where: { id }, select: { active: true } });
    if (!s) return NOT_FOUND;
    await tx.screen.update({ where: { id }, data: { active }, select: { id: true } });
    await audit(tx, a.userId, active ? "screen.on" : "screen.off", id, { active: s.active }, { active });
    return { ok: true as const, id };
  });
  // Switching a screen off blocks its devices for good: switching it on again
  // needs a new pairing code, so an old (maybe stolen) token stays dead.
  if (r.ok && !active) await prisma.screenToken.updateMany({ where: { screenId: id, revokedAt: null }, data: { revokedAt: new Date() } });
  return r;
}

/**
 * A new 8-digit code for this screen (an older open code stops working).
 * The digits are returned once and never stored.
 */
export async function newPairingCode(a: Actor, id: unknown, now = new Date()): Promise<{ ok: true; code: string; expiresAt: Date } | { ok: false; errors: FieldErrors }> {
  if (!canScreens(a.access, "devices")) return { ok: false, errors: { _form: "forbidden" } };
  if (!isId(id)) return { ok: false, errors: { _form: "notFound" } };
  const exists = await withDbContext(staffCtx(a), (tx) => tx.screen.count({ where: { id, active: true } }));
  if (!exists) return { ok: false, errors: { _form: "notFound" } };
  const expiresAt = new Date(now.getTime() + PAIRING_TTL_MS);
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = pairingCodeFrom(randomBytes(8));
    try {
      await prisma.$transaction(async (tx) => {
        await tx.screenPairing.updateMany({ where: { screenId: id, usedAt: null }, data: { expiresAt: now } });
        await tx.screenPairing.create({ data: { screenId: id, codeHash: sha256(code), expiresAt } });
        await tx.auditLog.createMany({ data: [{ actorId: a.userId, actorKind: "staff", action: "screen.pairing_code", entity: "screen", entityId: id, storeId: null, before: Prisma.DbNull, after: json({ expiresAt }) }] });
      });
      return { ok: true, code, expiresAt };
    } catch (error) {
      // The same 8 digits were drawn before (an old used code): draw again.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") continue;
      throw error;
    }
  }
  throw new Error("could not draw a free pairing code");
}

/** Unpair: every token of this screen stops working at once. */
export async function revokeScreenDevices(a: Actor, id: unknown, now = new Date()): Promise<ScreenResult> {
  if (!canScreens(a.access, "devices")) return FORBIDDEN;
  if (!isId(id)) return NOT_FOUND;
  const exists = await withDbContext(staffCtx(a), (tx) => tx.screen.count({ where: { id } }));
  if (!exists) return NOT_FOUND;
  await prisma.$transaction(async (tx) => {
    const res = await tx.screenToken.updateMany({ where: { screenId: id, revokedAt: null }, data: { revokedAt: now } });
    await tx.auditLog.createMany({ data: [{ actorId: a.userId, actorKind: "staff", action: "screen.revoke", entity: "screen", entityId: id, storeId: null, before: Prisma.DbNull, after: json({ revoked: res.count }) }] });
  });
  return { ok: true, id };
}

// ------------------------------------------------------------------ device

/**
 * The device sends the code it was given; on success it gets a token (shown once,
 * stored as a cookie). One code pairs one device.
 */
export async function pairDevice(rawCode: unknown, now = new Date()): Promise<{ ok: true; token: string; screenId: string } | { ok: false; error: "codeInvalid" }> {
  const code = normalizePairingCode(rawCode);
  if (!code) return { ok: false, error: "codeInvalid" };
  const token = randomBytes(32).toString("base64url");
  return prisma.$transaction(async (tx) => {
    // Lock the code row so two devices cannot use one code; dates are compared in
    // JS through Prisma (raw TIMESTAMP values come back as local time).
    const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM screen_pairings WHERE code_hash = ${sha256(code)} FOR UPDATE`;
    if (!locked.length) return { ok: false as const, error: "codeInvalid" as const };
    const p = await tx.screenPairing.findUniqueOrThrow({ where: { id: locked[0].id }, select: { id: true, screenId: true, usedAt: true, expiresAt: true } });
    if (p.usedAt || p.expiresAt <= now) return { ok: false as const, error: "codeInvalid" as const };
    const { id, screenId } = p;
    // The code names the screen: act as that device from here on, so RLS shows its row.
    await tx.$queryRaw`SELECT set_config('app.screen_id', ${toPgUuid(screenId)}, true)`;
    const screen = await tx.screen.findUnique({ where: { id: screenId }, select: { active: true } });
    if (!screen?.active) return { ok: false as const, error: "codeInvalid" as const };
    await tx.screenPairing.update({ where: { id }, data: { usedAt: now } });
    await tx.screenToken.create({ data: { screenId, tokenHash: sha256(token) } });
    return { ok: true as const, token, screenId };
  });
}

export type DeviceScreen = { id: string; name: string; kind: ScreenKind; orientation: Orientation; zoneKey: string | null };

/**
 * The screen behind a device token, or null (unknown, revoked, or the screen is off).
 * Also notes that the device is alive (at most once a minute).
 */
export async function screenForToken(token: unknown, now = new Date()): Promise<DeviceScreen | null> {
  if (typeof token !== "string" || !SCREEN_TOKEN.test(token)) return null;
  const t = await prisma.screenToken.findUnique({ where: { tokenHash: sha256(token) }, select: { id: true, screenId: true, revokedAt: true, lastUsedAt: true } });
  if (!t || t.revokedAt) return null;
  return withScreenDb(t.screenId, async (tx) => {
    const s = await tx.screen.findUnique({ where: { id: t.screenId }, select: { id: true, name: true, kind: true, orientation: true, zoneKey: true, active: true, lastSeenAt: true } });
    if (!s || !s.active) return null;
    if (!s.lastSeenAt || now.getTime() - s.lastSeenAt.getTime() >= SEEN_EVERY_MS) {
      await tx.screen.update({ where: { id: s.id }, data: { lastSeenAt: now }, select: { id: true } });
      await tx.screenToken.update({ where: { id: t.id }, data: { lastUsedAt: now }, select: { id: true } });
    }
    return { id: s.id, name: s.name, kind: s.kind as ScreenKind, orientation: s.orientation as Orientation, zoneKey: s.zoneKey };
  });
}
