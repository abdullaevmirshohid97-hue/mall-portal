import { describe, expect, it } from "vitest";
import {
  internalPath,
  localeFromPath,
  pickLocale,
  knownHosts,
  screenOrigin,
  siteOrigin,
  requestHost,
  resolveArea,
} from "./routing";

describe("resolveArea", () => {
  it("maps subdomains to areas", () => {
    expect(resolveArea("admin.example.uz")).toBe("admin");
    expect(resolveArea("kabinet.example.uz")).toBe("cabinet");
    expect(resolveArea("example.uz")).toBe("site");
  });

  it("ignores port and case, works with *.localhost", () => {
    expect(resolveArea("ADMIN.localhost:3000")).toBe("admin");
    expect(resolveArea("kabinet.localhost:3000")).toBe("cabinet");
    expect(resolveArea("localhost:3000")).toBe("site");
  });

  it("falls back to the public site for unknown or missing hosts", () => {
    expect(resolveArea("www.example.uz")).toBe("site");
    expect(resolveArea(null)).toBe("site");
  });
});

describe("localeFromPath", () => {
  it("reads a supported locale from the first segment", () => {
    expect(localeFromPath("/uz")).toBe("uz");
    expect(localeFromPath("/cy/stores")).toBe("cy");
    expect(localeFromPath("/ru/map/1")).toBe("ru");
  });

  it("returns null when the locale is missing or unknown", () => {
    expect(localeFromPath("/")).toBeNull();
    expect(localeFromPath("/stores")).toBeNull();
    expect(localeFromPath("/en/stores")).toBeNull();
  });
});

describe("pickLocale", () => {
  it("prefers Russian, Uzbek Cyrillic and Uzbek by header order", () => {
    expect(pickLocale("ru-RU,ru;q=0.9,en;q=0.8")).toBe("ru");
    expect(pickLocale("uz-Cyrl-UZ,uz;q=0.9")).toBe("cy");
    expect(pickLocale("uz-UZ,ru;q=0.8")).toBe("uz");
    expect(pickLocale("en-US,ru;q=0.5")).toBe("ru");
  });

  it("defaults to uz", () => {
    expect(pickLocale(null)).toBe("uz");
    expect(pickLocale("en-US,de;q=0.5")).toBe("uz");
  });
});

describe("internalPath", () => {
  it("inserts the area after the locale", () => {
    expect(internalPath("site", "/uz")).toBe("/uz/site");
    expect(internalPath("admin", "/ru/stores/5")).toBe("/ru/admin/stores/5");
  });

  it("never lets one host reach another area", () => {
    // A visitor on the public site typing /uz/admin stays inside "site".
    expect(internalPath("site", "/uz/admin")).toBe("/uz/site/admin");
    expect(internalPath("cabinet", "/uz/admin")).toBe("/uz/cabinet/admin");
  });
});

describe("requestHost", () => {
  const h = (o: Record<string, string>) => ({ get: (n: string) => o[n] ?? null });
  it("prefers X-Forwarded-Host (Next's own redirect render keeps the real host only there)", () => {
    expect(requestHost(h({ host: "localhost:3000", "x-forwarded-host": "admin.localhost:3000" }))).toBe("admin.localhost:3000");
  });
  it("takes the first value of a list and falls back to Host", () => {
    expect(requestHost(h({ host: "x", "x-forwarded-host": "kabinet.example.uz, proxy" }))).toBe("kabinet.example.uz");
    expect(requestHost(h({ host: "example.uz" }))).toBe("example.uz");
    expect(requestHost(h({}))).toBeNull();
  });
  it("ignores an X-Forwarded-Host that is not one of our hosts", () => {
    const known = knownHosts(["http://admin.localhost:3000", "http://kabinet.localhost:3000", undefined, "not a url"]);
    expect(known).toEqual(new Set(["admin.localhost:3000", "kabinet.localhost:3000"]));
    expect(requestHost(h({ host: "localhost:3000", "x-forwarded-host": "ADMIN.localhost:3000" }), known)).toBe("ADMIN.localhost:3000");
    expect(requestHost(h({ host: "localhost:3000", "x-forwarded-host": "admin.evil.example" }), known)).toBe("localhost:3000");
  });
});

describe("screenOrigin", () => {
  it("uses SCREEN_ORIGIN, else the admin origin with ekran.", () => {
    expect(screenOrigin("https://tv.example.uz/", "https://admin.example.uz")).toBe("https://tv.example.uz");
    expect(screenOrigin(undefined, "https://admin.example.uz")).toBe("https://ekran.example.uz");
    expect(screenOrigin("", undefined)).toBe("http://ekran.localhost:3000");
  });
});

describe("siteOrigin", () => {
  it("uses SITE_ORIGIN, else the admin origin without admin.", () => {
    expect(siteOrigin("https://poytaxt.uz/", "https://admin.example.uz")).toBe("https://poytaxt.uz");
    expect(siteOrigin(undefined, "https://admin.example.uz")).toBe("https://example.uz");
    expect(siteOrigin("", undefined)).toBe("http://localhost:3000");
  });
});
