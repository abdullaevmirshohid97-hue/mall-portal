// Screen counters (Stage 5 D; F34, F36). Pure: the device's batch format,
// shared by the player's queue, the /api/screen/stats route and tests.
import { z } from "zod";

/** What a device reports (qr_scan is counted by the server: the phone opens /k/…). */
export const DEVICE_STAT_KINDS = ["ad_shown", "kiosk_open", "route"] as const;
export type DeviceStatKind = (typeof DEVICE_STAT_KINDS)[number];
export const STAT_KINDS = [...DEVICE_STAT_KINDS, "qr_scan"] as const;
export type StatKind = (typeof STAT_KINDS)[number];

/** One counter bucket: an hour (UTC ISO; Tashkent is a whole hour ahead), a kind, an ad and a store. */
export type StatBucket = { kind: DeviceStatKind; adId: string | null; storeId: string | null; at: string; n: number };

export const MAX_STAT_BATCH = 500;
/**
 * Most one hourly bucket can hold: an ad every 3 s (1200), a kiosk touch or
 * route every 6 s (600). The database clips to the same numbers
 * (screen_stat_cap), so a stolen device token cannot add millions.
 */
export const STAT_CAP: Record<StatKind, number> = { ad_shown: 1200, kiosk_open: 600, route: 600, qr_scan: 600 };
const MAX_STAT_N = STAT_CAP.ad_shown;
/** Bytes of one POST body (500 buckets of ~150 bytes). */
export const MAX_STAT_BODY = 96 * 1024;

const HOUR_MS = 60 * 60 * 1000;

/** Start of the hour of `now`, as an ISO string (the bucket of a counter). */
export function hourStart(now: Date): string {
  return new Date(Math.floor(now.getTime() / HOUR_MS) * HOUR_MS).toISOString();
}

export const bucketKey = (b: Pick<StatBucket, "kind" | "adId" | "storeId" | "at">) => `${b.at}|${b.kind}|${b.adId ?? ""}|${b.storeId ?? ""}`;

const id = z.union([z.uuid(), z.null()]).default(null);
const batchShape = z.object({
  events: z
    .array(
      z.object({
        kind: z.enum(DEVICE_STAT_KINDS),
        adId: id,
        storeId: id,
        at: z.iso.datetime(),
        n: z.number().int().min(1).max(MAX_STAT_N),
      }),
    )
    .max(MAX_STAT_BATCH),
});

/** The batch a device POSTs, or null if anything in it is malformed (the whole batch is refused). */
export function parseStatBatch(raw: unknown): StatBucket[] | null {
  const r = batchShape.safeParse(raw);
  if (!r.success) return null;
  return r.data.events.map((e) => ({
    ...e,
    n: Math.min(e.n, STAT_CAP[e.kind]),
    adId: e.adId?.toLowerCase() ?? null,
    storeId: e.storeId?.toLowerCase() ?? null,
  }));
}

/** Adds one to the bucket for now (the device's queue; keeps at most `max` buckets, oldest dropped). */
export function addToQueue(queue: StatBucket[], e: Omit<StatBucket, "at" | "n">, now: Date, max = 2000): StatBucket[] {
  const b = { ...e, at: hourStart(now), n: 1 };
  const k = bucketKey(b);
  const hit = queue.find((q) => bucketKey(q) === k);
  if (hit) return queue.map((q) => (q === hit ? { ...q, n: Math.min(q.n + 1, STAT_CAP[q.kind]) } : q));
  return [...queue, b].slice(-max);
}

/** The queue after `sent` was stored: their counts are taken off (new counts since stay). */
export function afterSent(queue: StatBucket[], sent: readonly StatBucket[]): StatBucket[] {
  const done = new Map(sent.map((s) => [bucketKey(s), s.n]));
  return queue.map((q) => ({ ...q, n: q.n - (done.get(bucketKey(q)) ?? 0) })).filter((q) => q.n > 0);
}
