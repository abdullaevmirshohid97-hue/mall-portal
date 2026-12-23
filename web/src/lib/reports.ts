// Report periods and filters (Stage 14; F26). Pure: shared by pages, the CSV
// routes and tests. Days are Tashkent days (UTC+5, no daylight saving).

export const CHANNELS = ["online", "till"] as const;
export type Channel = (typeof CHANNELS)[number];
export const MAX_PERIOD_DAYS = 366;

export type Period = { from: string; to: string; fromAt: Date; toAt: Date };

const DAY = 86_400_000;
const TZ = 5 * 3_600_000;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** "YYYY-MM-DD" of a moment in Tashkent. */
export function tashkentDay(at: Date): string {
  return new Date(at.getTime() + TZ).toISOString().slice(0, 10);
}

function dayStart(s: string): Date | null {
  const m = DATE.exec(s);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) - TZ);
  return tashkentDay(d) === s ? d : null;
}

/**
 * [from 00:00, to 24:00) in Tashkent. Bad or missing dates fall back to the
 * last 30 days; a period longer than a year is cut to a year back from "to".
 */
export function parsePeriod(rawFrom: unknown, rawTo: unknown, now = new Date()): Period {
  const today = tashkentDay(now);
  const to = typeof rawTo === "string" && dayStart(rawTo) ? rawTo : today;
  const toAt = new Date(dayStart(to)!.getTime() + DAY);
  let fromAt = typeof rawFrom === "string" ? dayStart(rawFrom) : null;
  if (!fromAt || fromAt >= toAt) fromAt = new Date(toAt.getTime() - 30 * DAY);
  if (toAt.getTime() - fromAt.getTime() > MAX_PERIOD_DAYS * DAY) fromAt = new Date(toAt.getTime() - MAX_PERIOD_DAYS * DAY);
  return { from: tashkentDay(fromAt), to, fromAt, toAt };
}

export const parseChannel = (raw: unknown): Channel | null => (CHANNELS as readonly unknown[]).includes(raw) ? (raw as Channel) : null;

/** Share in whole percent, 0 when there is nothing to divide by. */
export const sharePct = (part: number, whole: number) => (whole > 0 ? Math.round((part * 100) / whole) : 0);

/** "YYYY-MM-DD HH:MM" in Tashkent, for files. */
export const tashkentTime = (at: Date) => new Date(at.getTime() + TZ).toISOString().slice(0, 16).replace("T", " ");
