// Kiosk directory tests (Stage 5 C, F35): which stores a kiosk lists, how its
// keyboard search finds them (Latin or Cyrillic), and its "you are here".
import { describe, expect, it } from "vitest";
import { filterKiosk, kioskCategories, kioskStart, kioskStores } from "./kiosk";
import { newFloor, type MapDoc } from "./map/doc";
import { rect } from "./map/geometry";

const f1 = { ...newFloor("f1", 1), name: { uz: "1-qavat" } };
const f2 = { ...newFloor("f2", 2), name: { uz: "2-qavat" } };
const doc: MapDoc = {
  floors: [
    // floor 2 listed first: the kiosk still names the lowest floor a store is on
    { ...f2, zones: [{ id: "z-sharq-2", type: "store", storeId: "s1", points: rect(0, 0, 10, 10) }] },
    {
      ...f1,
      zones: [
        { id: "door", type: "entrance", points: rect(0, 0, 10, 10) },
        { id: "z-sharq", type: "store", storeId: "s1", points: rect(20, 0, 10, 10) },
        { id: "z-amir", type: "store", storeId: "s2", points: rect(40, 0, 10, 10) },
        { id: "z-ghost", type: "store", storeId: "draft", points: rect(60, 0, 10, 10) },
        { id: "lift", type: "lift", points: rect(80, 0, 10, 10) },
      ],
    },
  ],
} as MapDoc;
const stores = [
  { id: "s1", slug: "sharq", name: { uz: "Sharq", cy: "Шарқ" }, unit: "A-12", logoUrl: null, categoryIds: ["shoes"] },
  { id: "s2", slug: "amir", name: { uz: "Amir" }, unit: "B-3", logoUrl: "/media/l/x/96.webp", categoryIds: ["kids"] },
  { id: "s3", slug: "off-map", name: { uz: "Xaritada yo'q" }, unit: null, logoUrl: null, categoryIds: ["kids"] },
];
const categories = [
  { id: "shoes", slug: "poyabzal", name: { uz: "Poyabzal", ru: "Обувь" } },
  { id: "kids", slug: "bolalar", name: { uz: "Bolalar" } },
  { id: "food", slug: "taom", name: { uz: "Taom" } },
];

describe("kiosk directory", () => {
  const list = kioskStores(doc, stores, categories, "uz");
  it("lists only stores on the map, once, by name, with their lowest floor", () => {
    expect(list.map((s) => [s.slug, s.floor, s.unit])).toEqual([
      ["amir", "1-qavat", "B-3"],
      ["sharq", "1-qavat", "A-12"],
    ]);
  });
  it("finds by any language, unit or category; filters by category", () => {
    expect(filterKiosk(list, "шарқ", null).map((s) => s.slug)).toEqual(["sharq"]);
    expect(filterKiosk(list, "b 3", null).map((s) => s.slug)).toEqual(["amir"]);
    expect(filterKiosk(list, "обувь", null).map((s) => s.slug)).toEqual(["sharq"]);
    expect(filterKiosk(list, "", "kids").map((s) => s.slug)).toEqual(["amir"]);
    expect(filterKiosk(list, "sharq", "kids")).toEqual([]);
    expect(filterKiosk(list, "", null)).toHaveLength(2);
  });
  it("offers only categories that have a store on the map", () => {
    expect(kioskCategories(list, categories, "uz")).toEqual([
      { id: "kids", name: "Bolalar" },
      { id: "shoes", name: "Poyabzal" },
    ]);
  });
  it("'you are here' is the kiosk's zone only while it is an entrance or QR zone", () => {
    expect(kioskStart(doc, "door")).toBe("door");
    expect(kioskStart(doc, "lift")).toBeNull();
    expect(kioskStart(doc, "gone")).toBeNull();
    expect(kioskStart(doc, null)).toBeNull();
  });
});
