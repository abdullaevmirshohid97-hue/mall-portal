import { describe, expect, it } from "vitest";
import { alternates, channelLinks, jsonLd, robotsTxt, sitemapXml, storeJsonLd } from "./seo";

describe("channelLinks", () => {
  it("keeps https profile links on each channel's own hosts, in a fixed order", () => {
    expect(
      channelLinks({
        MALL_YANDEX_MAPS_URL: "https://yandex.uz/maps/org/poytaxt/123",
        MALL_INSTAGRAM_URL: " https://www.instagram.com/poytaxt.mall ",
        MALL_TELEGRAM_CHANNEL_URL: "https://t.me/poytaxt_mall",
        MALL_GOOGLE_BUSINESS_URL: "https://maps.app.goo.gl/abc",
      }).map((l) => l.channel),
    ).toEqual(["instagram", "telegram", "google", "yandex"]);
  });

  it("leaves out http, foreign hosts, credentials and junk", () => {
    expect(
      channelLinks({
        MALL_INSTAGRAM_URL: "http://instagram.com/x",
        MALL_TELEGRAM_CHANNEL_URL: "https://t.me.evil.com/x",
        MALL_GOOGLE_BUSINESS_URL: "javascript:alert(1)",
        MALL_YANDEX_MAPS_URL: "https://user:pw@yandex.ru/maps",
      }),
    ).toEqual([]);
    expect(channelLinks({})).toEqual([]);
  });
});

describe("robotsTxt", () => {
  it("opens the site (not the API or the QR/kiosk redirects) and points at the sitemap", () => {
    const r = robotsTxt("site", "https://poytaxt.uz");
    expect(r).toContain("Allow: /");
    expect(r).toContain("Disallow: /api/");
    expect(r).toContain("Disallow: /uz/q/");
    expect(r).toContain("Disallow: /ru/k/");
    expect(r).toContain("Sitemap: https://poytaxt.uz/sitemap.xml");
  });

  it("closes admin, the cabinet and screens", () => {
    for (const area of ["admin", "cabinet", "screen"] as const) expect(robotsTxt(area, "https://poytaxt.uz")).toBe("User-agent: *\nDisallow: /\n");
  });
});

describe("sitemapXml", () => {
  it("one url per page and language, with hreflang alternates, escaped", () => {
    const x = sitemapXml("https://poytaxt.uz", [{ path: "/stores/a&b", lastModified: new Date("2026-12-20T00:00:00Z"), priority: 0.7 }]);
    expect(x.match(/<url>/g)).toHaveLength(3);
    expect(x).toContain("<loc>https://poytaxt.uz/cy/stores/a&amp;b</loc>");
    expect(x).toContain('hreflang="uz-Cyrl" href="https://poytaxt.uz/cy/stores/a&amp;b"');
    expect(x).toContain('hreflang="x-default" href="https://poytaxt.uz/uz/stores/a&amp;b"');
    expect(x).toContain("<lastmod>2026-12-20T00:00:00.000Z</lastmod>");
    expect(x).not.toMatch(/a&b/);
  });

  it("alternates name the language tags, not our URL segments", () => {
    expect(alternates("/map")).toEqual({ "uz-Latn": "/uz/map", "uz-Cyrl": "/cy/map", ru: "/ru/map", "x-default": "/uz/map" });
  });
});

describe("JSON-LD", () => {
  it("store text can never close the script tag", () => {
    const s = jsonLd(storeJsonLd("https://poytaxt.uz", "uz", { slug: "x", name: "</script><script>alert(1)", description: "", phone: null, hours: null, logoUrl: null }));
    expect(s).not.toContain("</script>");
    expect(JSON.parse(s).name).toBe("</script><script>alert(1)");
  });

  it("a store lists only what its card shows, inside the mall", () => {
    const s = storeJsonLd("https://poytaxt.uz", "ru", { slug: "bella", name: "Bella", description: "Kiyim", phone: "+998901112233", hours: { open: "10:00", close: "22:00" }, logoUrl: "/media/logo.webp" });
    expect(s).toMatchObject({
      "@type": "Store",
      url: "https://poytaxt.uz/ru/stores/bella",
      telephone: "+998901112233",
      openingHours: "Mo-Su 10:00-22:00",
      logo: "https://poytaxt.uz/media/logo.webp",
      containedInPlace: { "@type": "ShoppingCenter" },
    });
  });
});
