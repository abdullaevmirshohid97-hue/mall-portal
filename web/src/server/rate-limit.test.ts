// What this protects (review 2026-12-20):
//   * a flood of new keys (random kiosk ids, rotated headers) cannot push out
//     a bucket that is blocking someone right now, e.g. "pair:all";
//   * the client address used for limits is one short value.
import { afterEach, describe, expect, it } from "vitest";
import { clientIp, limitKeyOf, takeToken, reserveToken } from "./rate-limit";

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

describe("limitKeyOf (review 2026-12-20: IPv6 per /64)", () => {
  it("IPv4 and IPv4-mapped addresses stay per address", () => {
    expect(limitKeyOf("203.0.113.7")).toBe("203.0.113.7");
    expect(limitKeyOf("::ffff:203.0.113.7")).toBe("203.0.113.7");
  });

  it("every address of one /64 shares a key, in any spelling", () => {
    const a = limitKeyOf("2001:db8:12:34::1");
    expect(a).toBe("2001:db8:12:34::/64");
    expect(limitKeyOf("2001:0db8:0012:0034:ffff:1:2:3")).toBe(a);
    expect(limitKeyOf("[2001:DB8:12:34::abcd]")).toBe(a);
    expect(limitKeyOf("2001:db8:12:35::1")).not.toBe(a);
    expect(limitKeyOf("::1")).toBe("0:0:0:0::/64");
  });

  it("junk is kept as it came (still capped by clientIp)", () => {
    expect(limitKeyOf("not-an-ip")).toBe("not-an-ip");
    expect(limitKeyOf("1:2:3")).toBe("1:2:3");
  });
});

it("reserveToken holds a place while the work runs and gives it back once", () => {
  const key = `reserve-${Math.random()}`;
  const [a, b] = [reserveToken(key, 2, 1000, 0), reserveToken(key, 2, 1000, 0)];
  expect(reserveToken(key, 2, 1000, 0)).toBeNull();
  a!.giveBack();
  a!.giveBack(); // twice changes nothing: the other place stays taken
  expect(reserveToken(key, 2, 1000, 1)).not.toBeNull();
  expect(reserveToken(key, 2, 1000, 1)).toBeNull();
  expect(b).not.toBeNull();
  expect(reserveToken(key, 2, 1000, 1500)).not.toBeNull(); // the window passed
});
