import { describe, expect, it } from "vitest";
import { codeFromSource, dailySeries, mapPathFor, parseQrPointInput, QR_CODE_FORMAT, randomQrCode, scanChannel } from "./qr";

const zones = new Set(["z-entrance-a", "z-qr-lift"]);

describe("QR point input", () => {
  it("lower-cases the code and keeps a known zone", () => {
    const r = parseQrPointInput({ code: " Kirish-A ", zoneKey: "z-entrance-a", label: { uz: "Kirish A" }, target: "choice" }, zones);
    expect(r).toEqual({ ok: true, value: { code: "kirish-a", zoneKey: "z-entrance-a", label: { uz: "Kirish A" }, target: "choice" } });
  });

  it("makes a random code when none is given", () => {
    const r = parseQrPointInput({ code: "", label: { uz: "Lift" } }, zones, () => 0);
    expect(r.ok && r.value.code).toBe("aaaaaa");
    expect(r.ok && r.value.zoneKey).toBeNull();
    expect(r.ok && r.value.target).toBe("site");
  });

  it("refuses a bad code, an unknown zone and a missing Uzbek label", () => {
    const r = parseQrPointInput({ code: "a b", zoneKey: "gone", label: { ru: "Лифт" } }, zones);
    expect(r).toEqual({ ok: false, errors: { code: "qrCodeFormat", zoneKey: "invalid", "label.uz": "required" } });
  });
});

describe("QR helpers", () => {
  it("random codes avoid look-alike characters and fit the DB rule", () => {
    for (let i = 0; i < 50; i++) {
      const c = randomQrCode();
      expect(c).toMatch(QR_CODE_FORMAT);
      expect(c).not.toMatch(/[01ilo]/);
    }
  });

  it("reads the code back from ?src= / the bot payload", () => {
    expect(codeFromSource("qr-kirish-a")).toBe("kirish-a");
    expect(codeFromSource("store-abc")).toBeNull();
    expect(codeFromSource("qr-x")).toBeNull();
    expect(codeFromSource(undefined)).toBeNull();
  });

  it("builds the map link with the start zone and the source", () => {
    expect(mapPathFor("uz", "kirish-a", "z-entrance-a")).toBe("/uz/map?from=z-entrance-a&src=qr-kirish-a");
    expect(mapPathFor("ru", "lift", null)).toBe("/ru/map?src=qr-lift");
  });

  it("counts a scan for the fixed target, or for the visitor's pick on a choice point", () => {
    expect(scanChannel("site", "bot")).toBe("site");
    expect(scanChannel("bot", undefined)).toBe("bot");
    expect(scanChannel("choice", "bot")).toBe("bot");
    expect(scanChannel("choice", "x")).toBeNull();
  });

  it("fills missing Tashkent days with zeros, oldest first", () => {
    // 2026-12-16 20:00 UTC is already 17 December in Tashkent.
    const now = new Date("2026-12-16T20:00:00Z");
    const s = dailySeries([{ day: "2026-12-16", site: 3, bot: 1 }], 3, now);
    expect(s).toEqual([
      { day: "2026-12-15", site: 0, bot: 0 },
      { day: "2026-12-16", site: 3, bot: 1 },
      { day: "2026-12-17", site: 0, bot: 0 },
    ]);
  });
});

describe("QR scan filters", () => {
  it("does not count link-preview robots or requests without a browser", async () => {
    const { isPreviewBot } = await import("./qr");
    expect(isPreviewBot("TelegramBot (like TwitterBot)")).toBe(true);
    expect(isPreviewBot("WhatsApp/2.23.20.0")).toBe(true);
    expect(isPreviewBot("facebookexternalhit/1.1")).toBe(true);
    expect(isPreviewBot(null)).toBe(true);
    // Telegram's in-app browser is a person; only its preview robot is not.
    expect(isPreviewBot("Mozilla/5.0 (Linux; Android 14) Chrome/120.0 Mobile Telegram-Android/10.5")).toBe(false);
    expect(isPreviewBot("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1")).toBe(false);
    expect(isPreviewBot("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36")).toBe(false);
  });
});
