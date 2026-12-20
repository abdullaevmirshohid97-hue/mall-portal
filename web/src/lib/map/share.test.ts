import { describe, expect, it } from "vitest";
import { kioskRouteUrl, phoneRouteUrl } from "./share";

describe("phoneRouteUrl", () => {
  const base = { origin: "https://mall.example.uz", locale: "uz", storeSlug: "sharq-libos", fromZoneId: "z-entrance-1" };

  it("links to the public map with the store and the start point", () => {
    const u = new URL(phoneRouteUrl(base));
    expect(u.origin).toBe("https://mall.example.uz");
    expect(u.pathname).toBe("/uz/map");
    expect(u.searchParams.get("store")).toBe("sharq-libos");
    expect(u.searchParams.get("from")).toBe("z-entrance-1");
    expect(u.searchParams.has("lift")).toBe(false);
  });

  it("keeps the 'only lift' choice so the phone shows the same route", () => {
    expect(new URL(phoneRouteUrl({ ...base, onlyLift: true })).searchParams.get("lift")).toBe("1");
  });

  it("escapes ids instead of letting them break the query", () => {
    const u = new URL(phoneRouteUrl({ ...base, locale: "ru", fromZoneId: "a&store=evil" }));
    expect(u.searchParams.get("from")).toBe("a&store=evil");
    expect(u.searchParams.getAll("store")).toEqual(["sharq-libos"]);
  });

  it("ignores any path on the origin", () => {
    expect(new URL(phoneRouteUrl({ ...base, origin: "https://mall.example.uz/uz/map?x=1" })).pathname).toBe("/uz/map");
  });
});

describe("kioskRouteUrl", () => {
  it("goes through the counting link on the public site", () => {
    expect(kioskRouteUrl({ origin: "https://poytaxt.uz", locale: "uz", screenId: "0b7c3a8e-1f2d-4c5b-9a6e-7d8f9a0b1c2d", storeSlug: "amir", fromZoneId: "kirish-janub", onlyLift: true })).toBe(
      "https://poytaxt.uz/uz/k/0b7c3a8e-1f2d-4c5b-9a6e-7d8f9a0b1c2d/amir?from=kirish-janub&lift=1",
    );
  });
});
