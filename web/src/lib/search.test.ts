import { describe, expect, it } from "vitest";
import { matchesWords, queryWords, searchKey, searchKeyOf } from "./search";

describe("searchKey: Latin and Cyrillic give the same key (Stage 2 definition of done)", () => {
  const pairs: [string, string][] = [
    ["Sharq Libos", "Шарқ Либос"],
    ["O'zbek moda uyi", "Ўзбек мода уйи"],
    ["Oʻzbek", "Ўзбек"],
    ["G'alaba", "Ғалаба"],
    ["Yer", "Ер"],
    ["Choyxona", "Чойхона"],
    ["Shirinliklar", "Ширинликлар"],
    ["Hamkor", "Ҳамкор"],
    ["Yoqut", "Ёқут"],
  ];
  it.each(pairs)("%s = %s", (latin, cyrillic) => {
    expect(searchKey(latin)).toBe(searchKey(cyrillic));
  });

  it("lowercases, strips accents and signs, collapses spaces", () => {
    expect(searchKey("  Café — Kids'  ZONE #2 ")).toBe("cafe kids zone 2");
  });

  it("turns Russian into the same Latin form for both text and query", () => {
    expect(searchKey("Обувь")).toBe("obuv");
    expect(searchKey("Детская одежда")).toBe("detskaya odejda");
  });
});

describe("queryWords / matchesWords", () => {
  const store = searchKeyOf({ uz: "Sharq Libos", cy: "Шарқ Либос", ru: "Шарк Либос" }, "A-112");

  it("finds a store by a Latin, Cyrillic or Russian query, and by unit number", () => {
    for (const q of ["sharq", "ШАРҚ", "Шарк", "libos sharq", "a-112", "112"]) {
      expect(matchesWords(store, queryWords(q))).toBe(true);
    }
  });

  it("needs every word to match", () => {
    expect(matchesWords(store, queryWords("sharq poyabzal"))).toBe(false);
  });

  it("an empty or sign-only query is no filter", () => {
    expect(queryWords("")).toEqual([]);
    expect(queryWords("  ''' ")).toEqual([]);
    expect(queryWords(undefined)).toEqual([]);
  });

  it("caps the query length and the number of words", () => {
    expect(queryWords("a ".repeat(500)).length).toBe(1);
    expect(queryWords("q w e r t y u i o p").length).toBe(8);
  });
});
