import { describe, expect, it } from "vitest";
import {
  buildSearchText,
  completeness,
  missingCardItems,
  missingForPublish,
  normalizePhone,
  normalizeTelegram,
  parseCategoryInput,
  parseStoreInput,
  pickText,
  slugify,
  type CardFields,
} from "./catalog";

const full: CardFields = {
  name: { uz: "Moda", cy: "Мода", ru: "Мода" },
  description: { uz: "a", cy: "б", ru: "в" },
  unit: "214",
  phone: "+998901234567",
  openingHours: { daily: { open: "10:00", close: "22:00" } },
  logoUrl: "/media/logo.webp",
  categoryIds: ["c1"],
};

describe("slugify", () => {
  it("makes URL-safe Latin slugs, dropping Uzbek apostrophes", () => {
    expect(slugify("Oʻzbek Moda Uyi")).toBe("ozbek-moda-uyi");
    expect(slugify("  Café & Co.  ")).toBe("cafe-co");
    expect(slugify("Мода")).toBe("");
  });
});

describe("phone and telegram", () => {
  it("normalizes Uzbek phone numbers", () => {
    expect(normalizePhone("+998 (90) 123-45-67")).toBe("+998901234567");
    expect(normalizePhone("90 123 45 67")).toBe("+998901234567");
    expect(normalizePhone("998901234567")).toBe("+998901234567");
    expect(normalizePhone("+7 900 123 45 67")).toBeNull();
    expect(normalizePhone("12345")).toBeNull();
  });

  it("normalizes Telegram usernames and links", () => {
    expect(normalizeTelegram("@moda_shop")).toBe("@moda_shop");
    expect(normalizeTelegram("https://t.me/moda_shop")).toBe("@moda_shop");
    expect(normalizeTelegram("bad name")).toBeNull();
    expect(normalizeTelegram("@abc")).toBeNull();
  });
});

describe("parseStoreInput", () => {
  it("accepts a minimal draft and derives the slug", () => {
    const r = parseStoreInput({ name: { uz: "Sneaker Lab" }, description: {} });
    expect(r).toEqual({ ok: true, value: expect.objectContaining({ slug: "sneaker-lab", status: "draft", categoryIds: [] }) });
  });

  it("requires the Latin name", () => {
    const r = parseStoreInput({ name: { ru: "Магазин" }, description: {} });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toEqual({ "name.uz": "required" }); // no duplicate slug error
  });

  it("asks for a slug when the Latin name has no Latin letters", () => {
    const r = parseStoreInput({ name: { uz: "Мода" }, description: {} });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toEqual({ slug: "required" });
  });

  it("reports bad slug, phone, telegram and hours per field", () => {
    const r = parseStoreInput({
      name: { uz: "A" },
      description: {},
      slug: "Bad Slug!",
      phone: "123",
      telegram: "x",
      open: "25:00",
      close: "",
    });
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(r.errors).toEqual({
        slug: "slugInvalid",
        phone: "phoneInvalid",
        telegram: "telegramInvalid",
        open: "timeInvalid",
        close: "timeInvalid",
      });
  });

  it("rejects unknown status and non-UUID category ids", () => {
    const r = parseStoreInput({ name: { uz: "A" }, description: {}, status: "deleted", categoryIds: ["1; DROP"] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(["categoryIds.0", "status"]);
  });

  it("rejects overly long text", () => {
    const r = parseStoreInput({ name: { uz: "x".repeat(121) }, description: {} });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors["name.uz"]).toBe("tooLong");
  });

  it("normalizes contacts and builds opening hours", () => {
    const r = parseStoreInput({ name: { uz: "A" }, description: {}, phone: "90 123 45 67", telegram: "t.me/moda_shop", open: "10:00", close: "22:00" });
    expect(r.ok && r.value).toMatchObject({ phone: "+998901234567", telegram: "@moda_shop", openingHours: { daily: { open: "10:00", close: "22:00" } } });
  });
});

describe("card standard", () => {
  it("is 100% when every item is filled", () => {
    expect(completeness(full)).toBe(100);
    expect(missingCardItems(full)).toEqual([]);
  });

  it("counts each missing item equally", () => {
    const card = { ...full, logoUrl: null, description: { uz: "a" } };
    expect(missingCardItems(card)).toEqual(["descriptions", "logo"]);
    expect(completeness(card)).toBe(71);
    expect(completeness({ name: {}, description: {}, categoryIds: [] })).toBe(0);
  });

  it("blocks publishing without names in 3 languages, unit and category", () => {
    expect(missingForPublish(full)).toEqual([]);
    expect(missingForPublish({ ...full, name: { uz: "A" }, unit: undefined, categoryIds: [] })).toEqual(["names", "unit", "category"]);
    // Description and logo raise the percent but do not block publishing.
    expect(missingForPublish({ ...full, description: {}, logoUrl: null })).toEqual([]);
  });
});

describe("parseCategoryInput", () => {
  it("needs the name in all three languages", () => {
    const r = parseCategoryInput({ name: { uz: "Kiyim" }, sortOrder: "2" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toEqual({ "name.cy": "required", "name.ru": "required" });
  });

  it("derives slug and coerces sort order", () => {
    const r = parseCategoryInput({ name: { uz: "Poyabzal", cy: "Пойабзал", ru: "Обувь" }, sortOrder: "3" });
    expect(r).toEqual({ ok: true, value: { name: { uz: "Poyabzal", cy: "Пойабзал", ru: "Обувь" }, slug: "poyabzal", sortOrder: 3 } });
  });
});

describe("helpers", () => {
  it("builds one Latin search key from all names and the unit (Stage 2D)", () => {
    expect(buildSearchText({ uz: "Moda", cy: "Мода", ru: "Мода  Уй" }, "214")).toBe("moda moda moda uy 214");
  });

  it("picks the text in the wanted language with fallbacks", () => {
    expect(pickText({ uz: "Moda", ru: "Мода" }, "ru")).toBe("Мода");
    expect(pickText({ uz: "Moda" }, "cy")).toBe("Moda");
    expect(pickText(null, "uz")).toBe("");
  });
});
