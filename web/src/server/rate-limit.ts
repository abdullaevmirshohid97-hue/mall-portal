import "server-only";
// Small in-memory sliding-window limiter for one server process (Stage 2B uploads).
// The reverse proxy rate-limits by IP in front of everything (DEPLOY); this one
// limits per signed-in user, which the proxy cannot see. With several app
// servers it becomes per-server — then move it to Postgres or Redis.

type Window = { hits: number[] };
const buckets = new Map<string, Window>();
/** Hard cap on remembered keys: a flood of new keys (rotated headers) cannot eat memory. */
const MAX_KEYS = 20_000;

/** Records one hit for `key`; false if it already had `limit` hits in the last `windowMs`. */
export function takeToken(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  const w = buckets.get(key) ?? { hits: [] };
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
    // Drop idle keys first, then the least recently used ones down to 90%.
    for (const [k, v] of buckets) if (!v.hits.some((t) => now - t < windowMs)) buckets.delete(k);
    for (const k of buckets.keys()) {
      if (buckets.size <= MAX_KEYS * 0.9) break;
      buckets.delete(k);
    }
  }
  return true;
}
