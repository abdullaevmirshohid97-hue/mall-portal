// What this protects (review 2026-12-20):
//   * a flood of new keys (random kiosk ids, rotated headers) cannot push out
//     a bucket that is blocking someone right now, e.g. "pair:all";
//   * the client address used for limits is one short value.
import { afterEach, describe, expect, it } from "vitest";
import { clientIp, takeToken } from "./rate-limit";

describe("rate limit", () => {
  it("a flood of new keys does not reset a full bucket", () => {
    const now = 1_000_000;
    expect(takeToken("test:all", 2, 60_000, now)).toBe(true);
    expect(takeToken("test:all", 2, 60_000, now)).toBe(true);
    expect(takeToken("test:all", 2, 60_000, now)).toBe(false);
    for (let i = 0; i < 25_000; i++) takeToken(`flood:${i}`, 5, 60_000, now + 1);
    expect(takeToken("test:all", 2, 60_000, now + 2)).toBe(false); // still blocked
    expect(takeToken("test:all", 2, 60_000, now + 61_000)).toBe(true); // window passed
  });
});

describe("clientIp", () => {
  const saved = process.env.AUTH_IP_HEADER;
  afterEach(() => {
    process.env.AUTH_IP_HEADER = saved;
  });
  it("takes the first value of the proxy header, trimmed and capped", () => {
    delete process.env.AUTH_IP_HEADER;
    expect(clientIp(new Headers({ "x-real-ip": " 10.0.0.7 , 1.2.3.4" }))).toBe("10.0.0.7");
    expect(clientIp(new Headers())).toBe("unknown");
    expect(clientIp(new Headers({ "x-real-ip": "a".repeat(500) }))).toHaveLength(64);
    process.env.AUTH_IP_HEADER = "cf-connecting-ip";
    expect(clientIp(new Headers({ "x-real-ip": "10.0.0.7", "cf-connecting-ip": "5.6.7.8" }))).toBe("5.6.7.8");
  });
});
