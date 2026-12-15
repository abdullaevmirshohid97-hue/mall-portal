import { describe, expect, it } from "vitest";
import { cleanSlug, filterStores, type DirectoryCategory, type DirectoryStore } from "./directory";

const cats: DirectoryCategory[] = [
  { id: "c1", slug: "kiyim", name: { uz: "Kiyim", cy: "Кийим", ru: "Одежда" } },
  { id: "c2", slug: "elektronika", name: { uz: "Elektronika", cy: "Электроника", ru: "Электроника" } },
];
const stores: DirectoryStore[] = [
  { slug: "sharq-libos", name: { uz: "Sharq Libos", cy: "Шарқ Либос", ru: "Шарк Либос" }, unit: "A-112", logoUrl: null, categoryIds: ["c1"] },
  { slug: "tok-uy", name: { uz: "To'k uyi", cy: "Тўк уйи", ru: "Ток уйи" }, unit: "B-201", logoUrl: null, categoryIds: ["c2"] },
  { slug: "anor", name: { uz: "Anor", cy: "Анор", ru: "Анор" }, unit: null, logoUrl: null, categoryIds: ["c1", "c2"] },
];
const slugs = (r: DirectoryStore[]) => r.map((s) => s.slug);

describe("filterStores", () => {
  it("returns every store sorted by name in the visitor's alphabet", () => {
    // Uzbek Latin order ends with O', G', Sh, Ch, so "Sharq" comes after "To'k".
    expect(slugs(filterStores(stores, cats, { locale: "uz" }))).toEqual(["anor", "tok-uy", "sharq-libos"]);
    expect(slugs(filterStores(stores, cats, { locale: "ru" }))).toEqual(["anor", "tok-uy", "sharq-libos"]);
  });

  it("finds the same store from Latin, Cyrillic and Russian spelling", () => {
    for (const q of ["sharq", "Шарқ", "ШАРК", "libos"]) expect(slugs(filterStores(stores, cats, { q, locale: "uz" }))).toEqual(["sharq-libos"]);
    for (const q of ["to'k", "тўк", "tok"]) expect(slugs(filterStores(stores, cats, { q, locale: "cy" }))).toEqual(["tok-uy"]);
  });

  it("matches the unit number and category names in any language", () => {
    expect(slugs(filterStores(stores, cats, { q: "b-201", locale: "uz" }))).toEqual(["tok-uy"]);
    expect(slugs(filterStores(stores, cats, { q: "одежда", locale: "ru" }))).toEqual(["anor", "sharq-libos"]);
  });

  it("filters by category and combines it with the query", () => {
    expect(slugs(filterStores(stores, cats, { categoryId: "c2", locale: "uz" }))).toEqual(["anor", "tok-uy"]);
    expect(slugs(filterStores(stores, cats, { categoryId: "c2", q: "anor", locale: "uz" }))).toEqual(["anor"]);
    expect(filterStores(stores, cats, { q: "yo'q narsa", locale: "uz" })).toEqual([]);
  });
});

describe("cleanSlug", () => {
  it("accepts only URL slugs", () => {
    expect(cleanSlug("sharq-libos")).toBe("sharq-libos");
    for (const bad of [undefined, "", "Sharq", "../x", "a--b", "a".repeat(65), "x'; drop"]) expect(cleanSlug(bad)).toBeNull();
  });
});
