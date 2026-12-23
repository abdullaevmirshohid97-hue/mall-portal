// Report periods (Stage 14): Tashkent days, safe fallbacks, a year at most.
import { describe, expect, it } from "vitest";
import { parseChannel, parsePeriod, sharePct, tashkentDay, tashkentTime } from "./reports";

const now = new Date("2026-12-21T20:30:00Z"); // 01:30 on 22 Dec in Tashkent

describe("parsePeriod", () => {
  it("defaults to the last 30 Tashkent days", () => {
    const p = parsePeriod(undefined, undefined, now);
    expect(p.to).toBe("2026-12-22");
    expect(p.from).toBe("2026-11-23");
    expect(p.toAt.toISOString()).toBe("2026-12-22T19:00:00.000Z");
  });
  it("takes valid dates and refuses bad ones", () => {
    const p = parsePeriod("2026-12-01", "2026-12-10", now);
    expect([p.from, p.to]).toEqual(["2026-12-01", "2026-12-10"]);
    expect(p.fromAt.toISOString()).toBe("2026-11-30T19:00:00.000Z");
    expect(parsePeriod("2026-02-30", "2026-12-10", now).from).toBe("2026-11-11");
    expect(parsePeriod("2026-12-11", "2026-12-10", now).from).toBe("2026-11-11");
    expect(parsePeriod("x'; DROP", "2026-12-10", now).from).toBe("2026-11-11");
  });
  it("never longer than a year", () => {
    const p = parsePeriod("2020-01-01", "2026-12-10", now);
    expect((p.toAt.getTime() - p.fromAt.getTime()) / 86_400_000).toBe(366);
  });
});

describe("helpers", () => {
  it("channels, shares and Tashkent time", () => {
    expect(parseChannel("till")).toBe("till");
    expect(parseChannel("x")).toBeNull();
    expect(sharePct(1, 3)).toBe(33);
    expect(sharePct(5, 0)).toBe(0);
    expect(tashkentDay(now)).toBe("2026-12-22");
    expect(tashkentTime(now)).toBe("2026-12-22 01:30");
  });
});
