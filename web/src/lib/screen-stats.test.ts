// Screen counter tests (Stage 5 D): the device's hourly buckets survive being
// sent while new counts arrive, and a malformed batch is refused as a whole.
import { describe, expect, it } from "vitest";
import { addToQueue, afterSent, hourStart, parseStatBatch, STAT_CAP, type StatBucket } from "./screen-stats";

const AD = "0b7c3a8e-1f2d-4c5b-9a6e-7d8f9a0b1c2d";

describe("screen counters", () => {
  it("buckets by the hour", () => {
    expect(hourStart(new Date("2026-12-20T12:34:56.789Z"))).toBe("2026-12-20T12:00:00.000Z");
  });
  it("adds to the bucket of the hour; a new hour, kind, ad or store is a new bucket", () => {
    const t = new Date("2026-12-20T12:10:00Z");
    let q: StatBucket[] = [];
    q = addToQueue(q, { kind: "ad_shown", adId: AD, storeId: null }, t);
    q = addToQueue(q, { kind: "ad_shown", adId: AD, storeId: null }, new Date("2026-12-20T12:50:00Z"));
    q = addToQueue(q, { kind: "kiosk_open", adId: AD, storeId: null }, t);
    q = addToQueue(q, { kind: "ad_shown", adId: AD, storeId: null }, new Date("2026-12-20T13:00:00Z"));
    expect(q.map((b) => [b.kind, b.at.slice(11, 13), b.n])).toEqual([
      ["ad_shown", "12", 2],
      ["kiosk_open", "12", 1],
      ["ad_shown", "13", 1],
    ]);
    expect(addToQueue(q, { kind: "route", adId: null, storeId: null }, t, 3)).toHaveLength(3);
  });
  it("after a send, only what was sent is taken off", () => {
    const t = new Date("2026-12-20T12:10:00Z");
    let q: StatBucket[] = [];
    q = addToQueue(q, { kind: "ad_shown", adId: AD, storeId: null }, t);
    const sent = q;
    q = addToQueue(q, { kind: "ad_shown", adId: AD, storeId: null }, t); // counted while the POST was out
    expect(afterSent(q, sent).map((b) => b.n)).toEqual([1]);
    expect(afterSent(sent, sent)).toEqual([]);
  });
  it("a batch is checked as a whole", () => {
    const ok = { kind: "route", adId: AD.toUpperCase(), storeId: null, at: "2026-12-20T12:00:00.000Z", n: 3 };
    expect(parseStatBatch({ events: [ok] })).toEqual([{ ...ok, adId: AD }]);
    expect(parseStatBatch({ events: [ok, { ...ok, kind: "qr_scan" }] })).toBeNull(); // the server counts scans itself
    expect(parseStatBatch({ events: [{ ...ok, n: 0 }] })).toBeNull();
    expect(parseStatBatch({ events: [{ ...ok, adId: "x" }] })).toBeNull();
    expect(parseStatBatch({ events: Array(501).fill(ok) })).toBeNull();
    expect(parseStatBatch("nope")).toBeNull();
  });
  it("no bucket holds more than a real screen can do in an hour", () => {
    const ok = { kind: "route", adId: null, storeId: null, at: "2026-12-20T12:00:00.000Z", n: 900 };
    expect(parseStatBatch({ events: [ok] })?.[0].n).toBe(STAT_CAP.route); // clipped to 600
    expect(parseStatBatch({ events: [{ ...ok, kind: "ad_shown", n: 1200 }] })?.[0].n).toBe(1200);
    expect(parseStatBatch({ events: [{ ...ok, kind: "ad_shown", n: 1201 }] })).toBeNull();
    const t = new Date("2026-12-20T12:10:00Z");
    let q: StatBucket[] = [{ kind: "kiosk_open", adId: null, storeId: null, at: hourStart(t), n: STAT_CAP.kiosk_open }];
    q = addToQueue(q, { kind: "kiosk_open", adId: null, storeId: null }, t);
    expect(q[0].n).toBe(STAT_CAP.kiosk_open);
  });
});
