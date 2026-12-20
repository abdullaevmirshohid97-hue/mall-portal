import "server-only";
// Small in-memory sliding-window limiter for one server process (Stage 2B uploads).
// The reverse proxy rate-limits by IP in front of everything (DEPLOY); this one
// limits per signed-in user, which the proxy cannot see. With several app
// servers it becomes per-server — then move it to Postgres or Redis.

type Window = { hits: number[]; limit: number };
const buckets = new Map<string, Window>();
/** Hard cap on remembered keys: a flood of new keys (rotated headers) cannot eat memory. */
const MAX_KEYS = 20_000;

/** Records one hit for `key`; false if it already had `limit` hits in the last `windowMs`. */
export function takeToken(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  const w = buckets.get(key) ?? { hits: [], limit };
  w.limit = limit;
  w.hits = w.hits.filter((t) => now - t < windowMs);
  if (w.hits.length >= limit) {
    buckets.set(key, w);
    return false;
  }
  w.hits.push(now);
  // Re-insert so Map order is "least recently used first".
  buckets.delete(key);
  buckets.set(key, w);
  if (buckets.size > MAX_KEYS) {
    // Drop idle keys first, then the least recently used ones down to 90%,
    // but keep the ones that are blocking someone right now: a flood of new
    // keys must not reset "pair:all" or a login limit (review 2026-12-20).
    for (const [k, v] of buckets) if (!v.hits.some((t) => now - t < windowMs)) buckets.delete(k);
    for (const [k, v] of buckets) {
      if (buckets.size <= MAX_KEYS * 0.9) break;
      if (v.hits.length < v.limit) buckets.delete(k);
    }
    // Memory still wins over a flood of full buckets.
    for (const k of buckets.keys()) {
      if (buckets.size <= MAX_KEYS * 1.5) break;
      buckets.delete(k);
    }
  }
  return true;
}

/**
 * The client's address for rate limits: the header the reverse proxy sets and
 * overwrites (AUTH_IP_HEADER, default x-real-ip; DEPLOY.md). Only the first
 * value, trimmed and capped, so odd header values cannot make long keys.
 */
export function clientIp(headers: Headers): string {
  const raw = headers.get(process.env.AUTH_IP_HEADER?.trim() || "x-real-ip") ?? "";
  return raw.split(",")[0].trim().slice(0, 64) || "unknown";
}
