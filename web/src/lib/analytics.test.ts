import { describe, expect, it } from "vitest";
import { bucketOf, groupSeries, normalizeTerm, parseSiteEvent, pickGroup, pickPeriod, sameSiteOrigin, sourceFrom, zeroCounts, type Counts } from "./analytics";

describe("normalizeTerm", () => {
  it("lowercases, trims, joins spaces and cuts at 40", () => {
    expect(normalizeTerm("  Nike   KROSSOVKA ")).toBe("nike krossovka");
    expect(normalizeTerm("x".repeat(60))).toHaveLength(40);
    expect(normalizeTerm("   ")).toBeNull();
    expect(normalizeTerm("a".repeat(39) + "😀😀")).toBe("a".repeat(39) + "😀"); // never half an emoji
    expect(normalizeTerm(42)).toBeNull();
  });

  it("drops what looks like personal data: a phone or card number, an e-mail", () => {
    expect(normalizeTerm("+998 90 123 45 67")).toBeNull();
    expect(normalizeTerm("ali@mail.uz")).toBeNull();
    expect(normalizeTerm("@shop")).toBeNull();
    expect(normalizeTerm("iphone 15")).toBe("iphone 15"); // a model number stays
  });
});

describe("sourceFrom", () => {
  it("our own links first: QR stickers, kiosks, the bot", () => {
    expect(sourceFrom({ src: "qr-kirish-a" })).toBe("qr");
    expect(sourceFrom({ src: "kiosk", referrer: "https://instagram.com/" })).toBe("kiosk");
    expect(sourceFrom({ src: "bot" })).toBe("bot");
  });

  it("then utm_source, mapped to a closed list", () => {
    expect(sourceFrom({ utmSource: "Instagram" })).toBe("instagram");
    expect(sourceFrom({ utmSource: "google_business" })).toBe("maps");
    expect(sourceFrom({ utmSource: "yandex_maps" })).toBe("maps");
    expect(sourceFrom({ utmSource: "telegram" })).toBe("telegram");
    expect(sourceFrom({ utmSource: "spam-campaign-123" })).toBe("other");
  });

  it("then the referrer's host; our own host is direct", () => {
    expect(sourceFrom({ referrer: "https://www.google.com/" })).toBe("search");
    expect(sourceFrom({ referrer: "https://yandex.uz/search/?text=poytaxt" })).toBe("search");
    expect(sourceFrom({ referrer: "https://yandex.uz/maps/10335/tashkent/" })).toBe("maps");
    expect(sourceFrom({ referrer: "https://l.instagram.com/?u=x" })).toBe("instagram");
    expect(sourceFrom({ referrer: "https://t.me/poytaxt_mall" })).toBe("telegram");
    expect(sourceFrom({ referrer: "https://poytaxt.uz/uz/stores", selfHost: "poytaxt.uz" })).toBe("direct");
    expect(sourceFrom({ referrer: "https://blog.example.com/a" })).toBe("other");
    expect(sourceFrom({ referrer: "not a url" })).toBe("direct");
    expect(sourceFrom({})).toBe("direct");
  });
});

describe("parseSiteEvent", () => {
  it("accepts a page view; an unknown source becomes direct", () => {
    expect(parseSiteEvent({ k: "page_view", src: "qr" })).toEqual({ kind: "page_view", source: "qr", store: null, term: null });
    expect(parseSiteEvent({ k: "page_view", src: "evil" })).toEqual({ kind: "page_view", source: "direct", store: null, term: null });
  });

  it("store events need a valid slug; other events drop it", () => {
    expect(parseSiteEvent({ k: "contact_phone", src: "direct", s: "sharq-libos" })?.store).toBe("sharq-libos");
    expect(parseSiteEvent({ k: "store_view", src: "direct" })).toBeNull();
    expect(parseSiteEvent({ k: "store_view", s: "Bad Slug!" })).toBeNull();
    expect(parseSiteEvent({ k: "store_view", s: "a".repeat(65) })).toBeNull();
    expect(parseSiteEvent({ k: "promo_view", s: "sharq-libos" })?.store).toBeNull();
  });

  it("searches need a term that is not personal data", () => {
    expect(parseSiteEvent({ k: "search", t: " Krossovka " })?.term).toBe("krossovka");
    expect(parseSiteEvent({ k: "search_empty", t: "+998901234567" })).toBeNull();
    expect(parseSiteEvent({ k: "search" })).toBeNull();
    expect(parseSiteEvent({ k: "page_view", t: "secret" })?.term).toBeNull();
  });

  it("refuses junk", () => {
    for (const raw of [null, "x", [], { k: "delete_all" }, { k: "__proto__" }]) expect(parseSiteEvent(raw)).toBeNull();
  });
});

describe("sameSiteOrigin", () => {
  it("only our site's origin, exactly", () => {
    expect(sameSiteOrigin("https://poytaxt.uz", "https://poytaxt.uz/")).toBe(true);
    expect(sameSiteOrigin("https://admin.poytaxt.uz", "https://poytaxt.uz")).toBe(false);
    expect(sameSiteOrigin("https://poytaxt.uz.evil.com", "https://poytaxt.uz")).toBe(false);
    expect(sameSiteOrigin(null, "https://poytaxt.uz")).toBe(false);
  });
});

describe("report helpers", () => {
  it("periods and groups fall back to 30 days, by day", () => {
    expect(pickPeriod("90")).toBe(90);
    expect(pickPeriod("365")).toBe(30);
    expect(pickGroup("week")).toBe("week");
    expect(pickGroup("year")).toBe("day");
  });

  it("weeks start on Monday, months are YYYY-MM", () => {
    expect(bucketOf("2026-12-20", "week")).toBe("2026-12-14"); // Sunday -> Monday before
    expect(bucketOf("2026-12-14", "week")).toBe("2026-12-14");
    expect(bucketOf("2026-12-20", "month")).toBe("2026-12");
    expect(bucketOf("2026-12-20", "day")).toBe("2026-12-20");
  });

  it("fills empty days and sums into buckets", () => {
    const c = (n: number): Counts => ({ ...zeroCounts(), page_view: n });
    const days = new Map([
      ["2026-12-13", c(1)],
      ["2026-12-15", c(4)],
    ]);
    const byDay = groupSeries(days, "2026-12-13", "2026-12-15", "day");
    expect(byDay.map((r) => [r.bucket, r.counts.page_view])).toEqual([
      ["2026-12-13", 1],
      ["2026-12-14", 0],
      ["2026-12-15", 4],
    ]);
    const byWeek = groupSeries(days, "2026-12-13", "2026-12-15", "week");
    expect(byWeek.map((r) => [r.bucket, r.counts.page_view])).toEqual([
      ["2026-12-07", 1],
      ["2026-12-14", 4],
    ]);
  });
});
