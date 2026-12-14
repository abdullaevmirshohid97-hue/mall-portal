import { describe, expect, it } from "vitest";
import { checkMap, hasErrors } from "./check";
import { newFloor, parseMapDoc, type Floor, type MapDoc, type Zone } from "./doc";
import { area, centroid, fitToBox, insideStrict, polygonsOverlap, rect, rotate, sideOf, type Point } from "./geometry";

const STORE_A = "11111111-1111-4111-8111-111111111111";
const STORE_B = "22222222-2222-4222-8222-222222222222";

describe("geometry", () => {
  it("area and centroid of a rectangle", () => {
    const r = rect(10, 20, 100, 50);
    expect(area(r)).toBe(5000);
    expect(centroid(r)).toEqual([60, 45]);
  });

  it("shops that share a wall or a corner do not overlap", () => {
    expect(polygonsOverlap(rect(0, 0, 10, 10), rect(10, 0, 10, 10))).toBe(false);
    expect(polygonsOverlap(rect(0, 0, 10, 10), rect(10, 10, 10, 10))).toBe(false);
  });

  it("finds real overlaps: crossing, containment and identical shapes", () => {
    expect(polygonsOverlap(rect(0, 0, 10, 10), rect(5, 5, 10, 10))).toBe(true);
    expect(polygonsOverlap(rect(0, 0, 100, 100), rect(10, 10, 5, 5))).toBe(true);
    expect(polygonsOverlap(rect(0, 0, 10, 10), rect(0, 0, 10, 10))).toBe(true);
  });

  it("points on the boundary are not strictly inside", () => {
    expect(insideStrict([0, 5], rect(0, 0, 10, 10))).toBe(false);
    expect(insideStrict([5, 5], rect(0, 0, 10, 10))).toBe(true);
  });

  it("rotating by 90° keeps the area and the center", () => {
    const r = rect(0, 0, 40, 20);
    const turned = rotate(r, 90);
    expect(area(turned)).toBeCloseTo(800);
    expect(centroid(turned)[0]).toBeCloseTo(20);
    expect(centroid(turned)[1]).toBeCloseTo(10);
  });

  it("resizing by a handle maps the shape onto the new box", () => {
    const out = fitToBox(rect(0, 0, 10, 10), { x: 0, y: 0, w: 10, h: 10 }, { x: 5, y: 5, w: 20, h: 40 });
    expect(out).toEqual(rect(5, 5, 20, 40));
  });

  it("compass side follows the north arrow", () => {
    expect(sideOf(1, 0, 0)).toBe("east");
    expect(sideOf(0, -1, 0)).toBe("north");
    expect(sideOf(-1, 0, 0)).toBe("west");
    // North arrow pointing right: moving right is north.
    expect(sideOf(1, 0, 90)).toBe("north");
  });
});

const zone = (id: string, points: Point[], extra: Partial<Zone> = {}): Zone => ({ id, type: "store", points, ...extra });

function floorWith(id: string, level: number, zones: Zone[], nodes: [string, number, number][] = [], edges: [string, string][] = []): Floor {
  return { ...newFloor(id, level), zones, paths: { nodes: nodes.map(([nid, x, y]) => ({ id: nid, x, y })), edges } };
}

describe("map document", () => {
  it("accepts a new floor and rejects unknown fields", () => {
    expect(parseMapDoc({ floors: [newFloor("f1", 1)] }).ok).toBe(true);
    expect(parseMapDoc({ floors: [{ ...newFloor("f1", 1), script: "<x>" }] }).ok).toBe(false);
    expect(parseMapDoc({ floors: [], extra: 1 }).ok).toBe(false);
  });

  it("rejects a zone with fewer than 3 points and a background outside /media", () => {
    const f = floorWith("f1", 1, [zone("z1", [[0, 0], [1, 1]])]);
    expect(parseMapDoc({ floors: [f] }).ok).toBe(false);
    const g = { ...newFloor("f1", 1), background: { url: "https://evil.example/x.png", opacity: 1 } };
    expect(parseMapDoc({ floors: [g] }).ok).toBe(false);
    // Review 2026-12-15: no climbing out of /media.
    for (const url of ["/media/../api/x", "/media//x.png"]) expect(parseMapDoc({ floors: [{ ...g, background: { url, opacity: 1 } }] }).ok).toBe(false);
    expect(parseMapDoc({ floors: [{ ...g, background: { url: "/media/plans/f1.webp", opacity: 1 } }] }).ok).toBe(true);
  });
});

describe("checkMap", () => {
  const corridor: [string, number, number][] = [
    ["n1", 100, 300],
    ["n2", 300, 300],
  ];
  const ok: MapDoc = {
    floors: [
      floorWith("f1", 1, [zone("a", rect(80, 200, 60, 95), { storeId: STORE_A }), zone("b", rect(280, 200, 60, 95), { storeId: STORE_B })], corridor, [["n1", "n2"]]),
    ],
  };

  it("a clean floor has no issues", () => {
    expect(checkMap(ok, new Set([STORE_A, STORE_B]))).toEqual([]);
  });

  it("flags an unlinked store zone and a link to a missing store", () => {
    const doc: MapDoc = { floors: [{ ...ok.floors[0], zones: [zone("a", rect(80, 200, 60, 95)), zone("b", rect(280, 200, 60, 95), { storeId: STORE_B })] }] };
    const issues = checkMap(doc, new Set([STORE_A]));
    expect(issues.map((i) => i.code).sort()).toEqual(["unknownStore", "unlinkedStore"]);
    expect(hasErrors(issues)).toBe(true);
  });

  it("flags overlapping zones and a zone far from the corridor", () => {
    const doc: MapDoc = {
      floors: [{ ...ok.floors[0], zones: [...ok.floors[0].zones, zone("c", rect(100, 220, 30, 30), { storeId: null, type: "empty" }), zone("far", rect(800, 600, 40, 40), { type: "service" })] }],
    };
    const codes = checkMap(doc).map((i) => i.code);
    expect(codes).toContain("overlap");
    expect(codes).toContain("notOnCorridor");
  });

  it("warns when zones hang on two separate corridor networks", () => {
    const doc: MapDoc = { floors: [{ ...ok.floors[0], paths: { nodes: corridor.map(([id, x, y]) => ({ id, x, y })), edges: [] } }] };
    expect(checkMap(doc).map((i) => i.code)).toContain("corridorSplit");
  });

  it("a lift must exist on at least two floors", () => {
    const lift = zone("l1", rect(180, 200, 40, 95), { type: "lift", connector: "east" });
    const doc: MapDoc = { floors: [{ ...ok.floors[0], zones: [...ok.floors[0].zones, lift] }] };
    expect(checkMap(doc).map((i) => i.code)).toContain("lonelyConnector");
    const second = floorWith("f2", 2, [{ ...lift, id: "l2" }], corridor, [["n1", "n2"]].map(([a, b]) => [a + "x", b + "x"]) as [string, string][]);
    const fixedSecond = { ...second, paths: { nodes: corridor.map(([id, x, y]) => ({ id: id + "x", x, y })), edges: [["n1x", "n2x"]] as [string, string][] } };
    const doc2: MapDoc = { floors: [{ ...ok.floors[0], zones: [...ok.floors[0].zones, lift] }, fixedSecond] };
    expect(checkMap(doc2).map((i) => i.code)).not.toContain("lonelyConnector");
  });

  it("two floors on the same level and an edge to a missing node are errors", () => {
    const doc: MapDoc = { floors: [ok.floors[0], { ...ok.floors[0], id: "f9", zones: [], paths: { nodes: [{ id: "q", x: 1, y: 1 }], edges: [["q", "zz"]] } }] };
    const codes = checkMap(doc).filter((i) => i.level === "error").map((i) => i.code);
    expect(codes).toContain("duplicateLevel");
    expect(codes).toContain("badEdge");
  });
});
