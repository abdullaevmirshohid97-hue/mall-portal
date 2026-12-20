// Site and bot analytics rules (Stage 7 A; PRD F12, F28). Pure: shared by the
// browser tracker, the /api/e beacon, the bot API, the admin report and tests.
// No personal data: no IP, no user agent, no user id is ever stored; a search
// term that looks like a phone number or an e-mail is not stored either.

export const SITE_KINDS = [
  "page_view",
  "search",
  "search_empty",
  "store_view",
  "promo_view",
  "contact_phone",
  "contact_telegram",
  "contact_route",
  "contact_bot",
] as const;
export type SiteKind = (typeof SITE_KINDS)[number];

/** The contact kinds: a click that leads a visitor to the store. */
export const CONTACT_KINDS = ["contact_phone", "contact_telegram", "contact_route", "contact_bot"] as const satisfies readonly SiteKind[];

/** A closed list (same as the site_stats_source CHECK): a made-up utm_source cannot add rows. */
export const SOURCES = ["direct", "qr", "kiosk", "bot", "search", "instagram", "telegram", "facebook", "maps", "other"] as const;
export type Source = (typeof SOURCES)[number];

export const MAX_TERM = 40;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const isKind = (v: unknown): v is SiteKind => typeof v === "string" && (SITE_KINDS as readonly string[]).includes(v);
export const isSource = (v: unknown): v is Source => typeof v === "string" && (SOURCES as readonly string[]).includes(v);

/** Kinds that need a store (its slug). */
export function needsStore(kind: SiteKind): boolean {
  return kind === "store_view" || kind.startsWith("contact_");
}

/**
 * "  Nike   KROSSOVKA " -> "nike krossovka". Null when empty, or when it looks
 * like personal data (5+ digits: a phone or card number; "@": an e-mail or a handle).
 */
export function normalizeTerm(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  // Cut by characters (code points), not UTF-16 units: an emoji is never split in half.
  const t = Array.from(raw.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim()).slice(0, MAX_TERM).join("").trim();
  if (!t) return null;
  if (/@/.test(t) || (t.match(/\d/g)?.length ?? 0) >= 5) return null;
  return t;
}

/** Utm/referrer names -> our channel names (F28: the mall's own profiles). */
const CHANNELS: readonly [RegExp, Source][] = [
  [/(^|\.)(instagram\.com|l\.instagram\.com)$|^instagram$|^ig$/, "instagram"],
  [/(^|\.)(t\.me|telegram\.org|telegram\.me)$|^telegram$|^tg$/, "telegram"],
  [/(^|\.)(facebook\.com|fb\.com|l\.facebook\.com)$|^facebook$|^fb$/, "facebook"],
  [/(^|\.)maps\.google\.[a-z.]+$|(^|\.)2gis\.[a-z.]+$|^(google_business|gbp|google_maps|yandex_maps|2gis|maps)$/, "maps"],
  [/(^|\.)(google\.[a-z.]+|yandex\.[a-z.]+|bing\.com|duckduckgo\.com|mail\.ru)$|^(google|yandex|bing)$/, "search"],
];

function channelOf(name: string): Source | null {
  for (const [re, source] of CHANNELS) if (re.test(name)) return source;
  return null;
}

/**
 * Where this visit came from, worked out once when the visitor lands:
 * ?src= (our own QR, kiosk and bot links) first, then utm_source, then the
 * referrer's host. Our own host as the referrer counts as direct.
 */
export function sourceFrom(input: { src?: string | null; utmSource?: string | null; referrer?: string | null; selfHost?: string | null }): Source {
  const src = input.src?.trim().toLowerCase() ?? "";
  if (src.startsWith("qr-")) return "qr";
  if (src === "kiosk") return "kiosk";
  if (src === "bot") return "bot";
  const utm = input.utmSource?.trim().toLowerCase().slice(0, 40) ?? "";
  if (utm) return channelOf(utm) ?? "other";
  if (input.referrer) {
    let host = "";
    try {
      const u = new URL(input.referrer);
      host = u.hostname.toLowerCase();
      if (host.startsWith("yandex.") && u.pathname.startsWith("/maps")) return "maps";
      if (host.startsWith("www.google.") && u.pathname.startsWith("/maps")) return "maps";
    } catch {
      return "direct";
    }
    if (!host || host === input.selfHost?.split(":")[0].toLowerCase()) return "direct";
    return channelOf(host.replace(/^www\./, "")) ?? "other";
  }
  return "direct";
}

/** Only pages of our own site may send events (a browser puts Origin on every POST). */
export function sameSiteOrigin(origin: string | null, expected: string): boolean {
  return origin !== null && origin.replace(/\/$/, "").toLowerCase() === expected.replace(/\/$/, "").toLowerCase();
}

export type SiteEvent = { kind: SiteKind; source: Source; store: string | null; term: string | null };

/**
 * The beacon body {k, src, s?, t?} -> an event, or null when it cannot be counted.
 * The database checks the store again (published only).
 */
export function parseSiteEvent(raw: unknown): SiteEvent | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (!isKind(r.k)) return null;
  const source: Source = isSource(r.src) ? r.src : "direct";
  let store: string | null = null;
  if (needsStore(r.k)) {
    if (typeof r.s !== "string" || r.s.length > 64 || !SLUG.test(r.s)) return null;
    store = r.s;
  }
  let term: string | null = null;
  if (r.k === "search" || r.k === "search_empty") {
    term = normalizeTerm(r.t);
    if (!term) return null;
  }
  return { kind: r.k, source, store, term };
}

// ----------------------------------------------------------------- report

export const PERIODS = [7, 30, 90] as const;
export const GROUPS = ["day", "week", "month"] as const;
export type Group = (typeof GROUPS)[number];

export const pickPeriod = (v: unknown): number => {
  const n = Number(v);
  return (PERIODS as readonly number[]).includes(n) ? n : 30;
};
export const pickGroup = (v: unknown): Group => ((GROUPS as readonly unknown[]).includes(v) ? (v as Group) : "day");

/** "2026-12-20" -> the bucket it falls in: the day, the Monday of its week, or "2026-12". */
export function bucketOf(day: string, group: Group): string {
  if (group === "day") return day;
  if (group === "month") return day.slice(0, 7);
  const d = new Date(`${day}T00:00:00Z`);
  const back = (d.getUTCDay() + 6) % 7; // Monday = 0
  return new Date(d.getTime() - back * 86_400_000).toISOString().slice(0, 10);
}

export type Counts = Record<SiteKind, number>;
export const zeroCounts = (): Counts => Object.fromEntries(SITE_KINDS.map((k) => [k, 0])) as Counts;

/**
 * Daily counts -> one row per bucket, oldest first, with empty days filled in
 * (a chart with a gap would hide a day with no visitors).
 */
export function groupSeries(days: ReadonlyMap<string, Counts>, from: string, to: string, group: Group): { bucket: string; counts: Counts }[] {
  const out = new Map<string, Counts>();
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86_400_000) {
    const day = new Date(t).toISOString().slice(0, 10);
    const b = bucketOf(day, group);
    const acc = out.get(b) ?? zeroCounts();
    const c = days.get(day);
    if (c) for (const k of SITE_KINDS) acc[k] += c[k];
    out.set(b, acc);
  }
  return [...out].map(([bucket, counts]) => ({ bucket, counts }));
}

/** Sum of the contact kinds. */
export const contactsOf = (c: Counts): number => CONTACT_KINDS.reduce((s, k) => s + c[k], 0);
