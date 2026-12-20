// The device's counter queue (Stage 5 D). Counts are added to hourly buckets in
// localStorage, so nothing is lost while the network is down or the page
// reloads; once a minute the player sends them to /api/screen/stats.
import { addToQueue, afterSent, MAX_STAT_BATCH, type DeviceStatKind, type StatBucket } from "@/lib/screen-stats";

const KEY = "screen-stats-v1";

function load(): StatBucket[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? (v as StatBucket[]) : [];
  } catch {
    return [];
  }
}

function save(queue: StatBucket[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(queue));
  } catch {
    // Storage full or off: the counts of this moment are lost, playback goes on.
  }
}

export function track(kind: DeviceStatKind, adId: string | null = null, storeId: string | null = null) {
  save(addToQueue(load(), { kind, adId, storeId }, new Date()));
}

let sending = false;

/** Sends up to one batch; what was stored is taken off the queue. */
export async function flushStats(): Promise<void> {
  const batch = load().slice(0, MAX_STAT_BATCH);
  if (sending || !batch.length) return;
  sending = true;
  try {
    const r = await fetch("/api/screen/stats", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ events: batch }) });
    // 400: the server can never take this batch (e.g. an old format); drop it instead of retrying forever.
    if (r.ok || r.status === 400) save(afterSent(load(), batch));
  } catch {
    // Offline: keep it for the next minute.
  } finally {
    sending = false;
  }
}
