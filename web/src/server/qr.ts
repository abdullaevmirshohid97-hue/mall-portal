import "server-only";
// QR points and their scans (Stage 4 C-D; PRD F15a, F19).
//   admin: the "map" section creates stickers, points them at a map zone,
//          switches them off and reads the counters (view = read, edit = write);
//   /q/<code>: anyone; resolves an active point and records one scan.
// The map zone is referenced by its key in the published map document.
import { Prisma } from "@/generated/prisma/client";
import type { FieldErrors, LocalizedText } from "@/lib/catalog";
import { canMap } from "@/lib/permissions";
import { dailySeries, normalizeQrCode, parseQrPointInput, QR_CODE_FORMAT, QR_ZONE_TYPES, type DayCount, type QrChannel, type QrTarget } from "@/lib/qr";
import { tashkentDay, dayStart } from "@/lib/promotions";
import type { Actor } from "./catalog";
import { withDbContext, withPublicDb } from "./db";
import { getPublicMap } from "./public-map";

export type QrResult = { ok: true; id: string } | { ok: false; errors: FieldErrors };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const fail = (errors: FieldErrors): QrResult => ({ ok: false, errors });
const FORBIDDEN = fail({ _form: "forbidden" });
const NOT_FOUND = fail({ _form: "notFound" });
const staffCtx = (a: Actor) => ({ userId: a.userId, storeIds: [], isMallStaff: true });
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
const DAY_MS = 86_400_000;
/** Days in the per-point chart. */
export const CHART_DAYS = 30;

type Tx = Parameters<Parameters<typeof withDbContext>[1]>[0];

async function audit(tx: Tx, actorId: string, action: string, entityId: string, before: unknown, after: unknown) {
  await tx.auditLog.createMany({
    data: [
      {
        actorId,
        actorKind: "staff",
        action,
        entity: "qr_point",
        entityId,
        storeId: null,
        before: before === null ? Prisma.DbNull : json(before),
        after: after === null ? Prisma.DbNull : json(after),
      },
    ],
  });
}

// ------------------------------------------------------------------ zones

export type QrZone = { key: string; type: (typeof QR_ZONE_TYPES)[number]; label: LocalizedText | null; floorName: LocalizedText };

/** The qr and entrance zones of the published map: where a sticker can say "You are here". */
export async function qrZones(): Promise<QrZone[]> {
  const map = await getPublicMap();
  if (!map) return [];
  return map.doc.floors.flatMap((f) =>
    f.zones
      .filter((z): z is typeof z & { type: QrZone["type"] } => (QR_ZONE_TYPES as readonly string[]).includes(z.type))
      .map((z) => ({ key: z.id, type: z.type, label: (z.label as LocalizedText | undefined) ?? null, floorName: f.name as LocalizedText })),
  );
}

// ------------------------------------------------------------------ admin

const pointSelect = { id: true, code: true, zoneKey: true, label: true, target: true, active: true, createdAt: true } satisfies Prisma.QrPointSelect;
type PointRow = Prisma.QrPointGetPayload<{ select: typeof pointSelect }>;

export type Counts = { today: number; week: number; month: number; total: number };
export type QrPointRecord = Omit<PointRow, "target"> & {
  target: QrTarget;
  /** false when the published map no longer has the zone. */
  zoneOnMap: boolean;
  site: Counts;
  bot: Counts;
};

const zeroCounts = (): Counts => ({ today: 0, week: 0, month: 0, total: 0 });

/** All points with scan counters: today (Tashkent), last 7 and 30 days, all time; per channel. */
export async function listQrPoints(a: Actor, now = new Date()): Promise<QrPointRecord[] | null> {
  if (!canMap(a.access, "view")) return null;
  const zones = new Set((await qrZones()).map((z) => z.key));
  const today = dayStart(tashkentDay(now))!;
  const windows = { today, week: new Date(today.getTime() - 6 * DAY_MS), month: new Date(today.getTime() - 29 * DAY_MS) };
  return withDbContext(staffCtx(a), async (tx) => {
    const rows = await tx.qrPoint.findMany({ select: pointSelect, orderBy: [{ active: "desc" }, { createdAt: "asc" }] });
    const count = (since?: Date) =>
      tx.qrScan.groupBy({ by: ["pointId", "channel"], where: since ? { createdAt: { gte: since } } : {}, _count: { _all: true } });
    const [all, d1, d7, d30] = await Promise.all([count(), count(windows.today), count(windows.week), count(windows.month)]);
    const stats = new Map<string, { site: Counts; bot: Counts }>();
    const put = (list: typeof all, key: keyof Counts) => {
      for (const g of list) {
        const s = stats.get(g.pointId) ?? { site: zeroCounts(), bot: zeroCounts() };
        s[g.channel === "bot" ? "bot" : "site"][key] = g._count._all;
        stats.set(g.pointId, s);
      }
    };
    put(all, "total");
    put(d1, "today");
    put(d7, "week");
    put(d30, "month");
    return rows.map((r) => ({
      ...r,
      target: r.target as QrTarget,
      zoneOnMap: r.zoneKey === null || zones.has(r.zoneKey),
      ...(stats.get(r.id) ?? { site: zeroCounts(), bot: zeroCounts() }),
    }));
  });
}

export type QrPointDetail = { point: QrPointRecord; days: DayCount[] };

/** One point with its last 30 days, day by day. */
export async function getQrPoint(a: Actor, id: unknown, now = new Date()): Promise<QrPointDetail | null> {
  if (!canMap(a.access, "view") || !isId(id)) return null;
  const list = await listQrPoints(a, now);
  const point = list?.find((p) => p.id === id);
  if (!point) return null;
  const since = dayStart(tashkentDay(new Date(now.getTime() - (CHART_DAYS - 1) * DAY_MS)))!;
  // created_at is UTC without a zone (Prisma writes UTC); +5 h gives the Tashkent day.
  const sinceText = since.toISOString().replace("T", " ").replace("Z", "");
  const rows = await withDbContext(staffCtx(a), (tx) =>
    tx.$queryRaw<{ day: string; channel: string; n: bigint }[]>`
      SELECT to_char(created_at + interval '5 hours', 'YYYY-MM-DD') AS day, channel, count(*) AS n
      FROM qr_scans
      WHERE point_id = ${id}::uuid AND created_at >= ${sinceText}::timestamp
      GROUP BY 1, 2`,
  );
  const byDay = new Map<string, DayCount>();
  for (const r of rows) {
    const d = byDay.get(r.day) ?? { day: r.day, site: 0, bot: 0 };
    d[r.channel === "bot" ? "bot" : "site"] = Number(r.n);
    byDay.set(r.day, d);
  }
  return { point, days: dailySeries([...byDay.values()], CHART_DAYS, now) };
}

function dbError(error: unknown): string | null {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return "qrCodeTaken";
  const text = error instanceof Error ? `${error.message} ${String((error as { cause?: unknown }).cause ?? "")}` : "";
  if (/qr_points_code_key|duplicate key/.test(text)) return "qrCodeTaken";
  return null;
}

export async function createQrPoint(a: Actor, raw: unknown): Promise<QrResult> {
  if (!canMap(a.access, "edit")) return FORBIDDEN;
  const zones = new Set((await qrZones()).map((z) => z.key));
  const parsed = parseQrPointInput(raw, zones);
  if (!parsed.ok) return fail(parsed.errors);
  const v = parsed.value;
  try {
    return await withDbContext(staffCtx(a), async (tx) => {
      const row = await tx.qrPoint.create({ data: { ...v, label: json(v.label), createdById: a.userId }, select: { id: true } });
      await audit(tx, a.userId, "qr_point.create", row.id, null, v);
      return { ok: true as const, id: row.id };
    });
  } catch (error) {
    if (dbError(error) === "qrCodeTaken") return fail({ code: "qrCodeTaken" });
    throw error;
  }
}

/** Moves the sticker to another zone, renames it or changes where it leads. The code stays. */
export async function updateQrPoint(a: Actor, id: unknown, raw: unknown): Promise<QrResult> {
  if (!canMap(a.access, "edit")) return FORBIDDEN;
  if (!isId(id)) return NOT_FOUND;
  const zones = new Set((await qrZones()).map((z) => z.key));
  return withDbContext(staffCtx(a), async (tx) => {
    const before = await tx.qrPoint.findUnique({ where: { id }, select: { code: true, zoneKey: true, label: true, target: true } });
    if (!before) return NOT_FOUND;
    // The code is not editable: validate the rest with the stored one.
    const input = typeof raw === "object" && raw ? { ...raw, code: before.code } : raw;
    // A zone that was valid when saved stays allowed even if the new map dropped it.
    if (before.zoneKey) zones.add(before.zoneKey);
    const parsed = parseQrPointInput(input, zones);
    if (!parsed.ok) return fail(parsed.errors);
    const { zoneKey, label, target } = parsed.value;
    await tx.qrPoint.update({ where: { id }, data: { zoneKey, label: json(label), target }, select: { id: true } });
    await audit(tx, a.userId, "qr_point.update", id, before, { zoneKey, label, target });
    return { ok: true as const, id };
  });
}

/** Switched off: the link no longer counts and opens the plain map. */
export async function setQrPointActive(a: Actor, id: unknown, active: boolean): Promise<QrResult> {
  if (!canMap(a.access, "edit")) return FORBIDDEN;
  if (!isId(id)) return NOT_FOUND;
  return withDbContext(staffCtx(a), async (tx) => {
    const p = await tx.qrPoint.findUnique({ where: { id }, select: { active: true } });
    if (!p) return NOT_FOUND;
    await tx.qrPoint.update({ where: { id }, data: { active }, select: { id: true } });
    await audit(tx, a.userId, active ? "qr_point.on" : "qr_point.off", id, { active: p.active }, { active });
    return { ok: true as const, id };
  });
}

// ------------------------------------------------------------------ public

export type QrLink = { id: string; code: string; zoneKey: string | null; label: LocalizedText; target: QrTarget };

/** An active point by its printed code; null for an unknown or switched-off one. */
export async function resolveQr(rawCode: unknown): Promise<QrLink | null> {
  const code = normalizeQrCode(rawCode);
  if (!QR_CODE_FORMAT.test(code)) return null;
  const row = await withPublicDb((tx) =>
    tx.qrPoint.findFirst({ where: { code, active: true }, select: { id: true, code: true, zoneKey: true, label: true, target: true } }),
  );
  return row ? { ...row, label: row.label as LocalizedText, target: row.target as QrTarget } : null;
}

/** One scan. Plain INSERT: the public may add a scan but not read scans back. */
export async function recordScan(pointId: string, channel: QrChannel): Promise<void> {
  await withPublicDb((tx) => tx.qrScan.createMany({ data: [{ pointId, channel }] }));
}
