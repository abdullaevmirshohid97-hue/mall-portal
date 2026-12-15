import { describe, expect, it } from "vitest";
import { formatUzs, parsePrice, parseProductInput, productPublishGaps, reorderPositions } from "./products";

describe("parsePrice", () => {
  // Shop owners type prices the way they write them; the database stores whole so'm.
  it("accepts common spellings", () => {
    expect(parsePrice("1 290 000")).toBe(1290000);
    expect(parsePrice("1,290,000")).toBe(1290000);
    expect(parsePrice("340000 so'm")).toBe(340000);
    expect(parsePrice("720 000 сўм")).toBe(720000);
  });
  it("rejects zero, negatives, fractions and absurd values", () => {
    expect(parsePrice("0")).toBeNull();
    expect(parsePrice("-5")).toBeNull();
    expect(parsePrice("12.5x")).toBeNull();
    expect(parsePrice("99999999999")).toBeNull();
    expect(parsePrice("abc")).toBeNull();
  });
});

describe("parseProductInput", () => {
  const base = { name: { uz: "Jun qishki palto" }, description: {}, price: "1 290 000" };

  it("accepts a minimal draft", () => {
    const r = parseProductInput(base);
    expect(r).toEqual({
      ok: true,
      value: expect.objectContaining({ priceUzs: 1290000, salePriceUzs: null, mxik: null, categoryId: null, inStock: true, status: "draft" }),
    });
  });

  it("requires the Latin name and a price", () => {
    const r = parseProductInput({ name: { ru: "Пальто" }, description: {} });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toEqual({ "name.uz": "required", price: "required" });
  });

  it("checks sale price, MXIK and category per field", () => {
    const r = parseProductInput({ ...base, salePrice: "1 500 000", mxik: "123", categoryId: "nope" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toMatchObject({ salePrice: "saleNotLower", mxik: "mxikInvalid", categoryId: "invalid" });
  });

  it("normalizes MXIK with spaces and keeps a lower sale price", () => {
    const r = parseProductInput({ ...base, salePrice: "1 032 000", mxik: "06201001001000000 " });
    expect(r.ok && r.value).toMatchObject({ salePriceUzs: 1032000, mxik: "06201001001000000" });
  });
});

describe("productPublishGaps", () => {
  it("needs a Latin name, a price and one photo", () => {
    expect(productPublishGaps({ name: { uz: "Palto" }, priceUzs: 1, imageCount: 1 })).toEqual([]);
    expect(productPublishGaps({ name: {}, priceUzs: null, imageCount: 0 })).toEqual(["name", "price", "image"]);
  });
});

describe("reorderPositions", () => {
  // The client sends ids in its new order; a forged or stale list must not touch other stores' rows.
  it("keeps only known ids, once, and appends the ones not sent", () => {
    const pos = reorderPositions(["a", "b", "c", "d"], ["c", "x", "a", "c"]);
    expect([...pos.entries()]).toEqual([
      ["c", 10],
      ["a", 20],
      ["b", 30],
      ["d", 40],
    ]);
  });
});

describe("formatUzs", () => {
  it("groups thousands", () => {
    expect(formatUzs(1290000)).toBe("1 290 000");
    expect(formatUzs(950)).toBe("950");
  });
});
