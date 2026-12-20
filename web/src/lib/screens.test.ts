import { describe, expect, it } from "vitest";
import { formatPairingCode, normalizePairingCode, pairingCodeFrom, parseScreenInput, screenState } from "./screens";

const zones = new Set(["z-entrance-a"]);

describe("screen input", () => {
  it("a kiosk keeps its zone; a display never has one", () => {
    expect(parseScreenInput({ name: " Kirish kiosk ", kind: "kiosk", orientation: "portrait", zoneKey: "z-entrance-a" }, zones)).toEqual({
      ok: true,
      value: { name: "Kirish kiosk", kind: "kiosk", orientation: "portrait", zoneKey: "z-entrance-a" },
    });
    const d = parseScreenInput({ name: "Atrium", kind: "display", orientation: "landscape", zoneKey: "z-entrance-a" }, zones);
    expect(d.ok && d.value.zoneKey).toBeNull();
  });

  it("refuses a missing name, an unknown kind and an unknown zone", () => {
    expect(parseScreenInput({ name: "", kind: "tv" }, zones)).toEqual({ ok: false, errors: { kind: "invalid" } });
    expect(parseScreenInput({ name: "", kind: "kiosk", zoneKey: "gone" }, zones)).toEqual({ ok: false, errors: { name: "required", zoneKey: "invalid" } });
  });
});

describe("pairing code", () => {
  it("accepts 8 digits with spaces or a dash, nothing else", () => {
    expect(normalizePairingCode("1234 5678")).toBe("12345678");
    expect(normalizePairingCode("1234-5678")).toBe("12345678");
    expect(normalizePairingCode("1234567")).toBe("");
    expect(normalizePairingCode("1234567a")).toBe("");
    expect(normalizePairingCode(12345678)).toBe("");
  });

  it("makes 8 digits from random bytes and shows them in two groups", () => {
    const code = pairingCodeFrom(new Uint8Array([0, 9, 10, 255, 128, 77, 3, 200, 1]));
    expect(code).toBe("09058730");
    expect(formatPairingCode(code)).toBe("0905 8730");
  });
});

describe("screen state", () => {
  const now = new Date("2026-12-20T10:00:00Z");
  it("off, unpaired, online within 3 minutes, else offline", () => {
    expect(screenState({ active: false, paired: true, lastSeenAt: now }, now)).toBe("off");
    expect(screenState({ active: true, paired: false, lastSeenAt: null }, now)).toBe("unpaired");
    expect(screenState({ active: true, paired: true, lastSeenAt: new Date(now.getTime() - 60_000) }, now)).toBe("online");
    expect(screenState({ active: true, paired: true, lastSeenAt: new Date(now.getTime() - 5 * 60_000) }, now)).toBe("offline");
    expect(screenState({ active: true, paired: true, lastSeenAt: null }, now)).toBe("offline");
  });
});
