// Route tests (Stage 3D, F5): the fastest way, across floors, in plain words.
import { describe, expect, it } from "vitest";
import { newFloor, type Floor, type MapDoc, type Zone } from "./doc";
import { rect } from "./geometry";
import { findRoute, startZones } from "./route";

// Three floors 100 x 40 m (10 units = 1 m). A corridor along y = 200 from
// x = 100 to x = 900; a lift in the west (x 30..70) and an escalator in the east (x 930..970).
function floor(level: number, extra: Zone[] = []): Floor {
  const f = newFloor(`f${level}`, level);
  const xs = [100, 200, 300, 400, 500, 600, 700, 800, 900];
  return {
    ...f,
    width: 1000,
    height: 400,
    zones: [
      { id: `lift-${level}`, type: "lift", points: rect(30, 180, 40, 40), connector: "west" },
      { id: `esc-${level}`, type: "escalator", points: rect(930, 180, 40, 40), connector: "east" },
      ...extra,
    ],
    paths: {
      nodes: [{ id: "w", x: 72, y: 200 }, ...xs.map((x) => ({ id: `c${x}`, x, y: 200 })), { id: "e", x: 928, y: 200 }],
      edges: [["w", "c100"], ...xs.slice(1).map((x, i): [string, string] => [`c${xs[i]}`, `c${x}`]), ["c900", "e"]],
    },
  };
}

const doc: MapDoc = {
  floors: [
    floor(1, [{ id: "door", type: "entrance", points: rect(860, 230, 80, 20) }]),
    floor(2),
    floor(3, [{ id: "shop", type: "store", points: rect(100, 100, 80, 80) }]),
  ],
};

describe("findRoute", () => {
  it("takes the escalator next to the entrance, then walks west on floor 3", () => {
    const r = findRoute(doc, "door", "shop")!;
    expect(r.steps.map((s) => s.kind)).toEqual(["walk", "ride", "walk", "arrive"]);
    const ride = r.steps[1];
    expect(ride).toMatchObject({ kind: "ride", via: "escalator", side: "east", fromLevel: 1, toLevel: 3 });
    expect(r.steps[2]).toMatchObject({ kind: "walk", level: 3, side: "west" });
    expect(r.legs.map((l) => l.floorId)).toEqual(["f1", "f3"]);
  });

  it("only-lift routes avoid escalators and stairs", () => {
    const r = findRoute(doc, "door", "shop", { onlyLift: true })!;
    expect(r.steps.find((s) => s.kind === "ride")).toMatchObject({ via: "lift", side: "west", fromLevel: 1, toLevel: 3 });
    expect(r.steps[0]).toMatchObject({ kind: "walk", level: 1, side: "west" });
  });

  it("never walks through another shop and returns null when nothing connects", () => {
    const cut: MapDoc = { floors: [doc.floors[0], { ...doc.floors[2], zones: doc.floors[2].zones.filter((z) => z.type === "store") }] };
    expect(findRoute(cut, "door", "shop")).toBeNull();
    expect(findRoute(doc, "door", "nope")).toBeNull();
  });

  it("two escalators side by side on each floor are not a ride between themselves", () => {
    const twin = (level: number) => ({ id: `esc2-${level}`, type: "escalator" as const, points: rect(930, 230, 40, 30), connector: "east" });
    const d2: MapDoc = { floors: doc.floors.map((f) => ({ ...f, zones: [...f.zones, twin(f.level)] })) };
    const r = findRoute(d2, "door", "shop")!;
    const rides = r.steps.filter((s) => s.kind === "ride");
    expect(rides).toHaveLength(1);
    expect(rides[0]).toMatchObject({ fromLevel: 1, toLevel: 3 });
  });

  it("calls a connector in the middle of the floor central", () => {
    const mid: MapDoc = {
      floors: doc.floors.map((f) => ({ ...f, zones: f.zones.map((z) => (z.type === "escalator" ? { ...z, points: rect(480, 220, 40, 40) } : z)), paths: { ...f.paths, nodes: [...f.paths.nodes, { id: "m", x: 500, y: 262 }], edges: [...f.paths.edges, ["c500", "m"] as [string, string]] } })),
    };
    expect(findRoute(mid, "door", "esc-3")!.steps.find((s) => s.kind === "ride")).toMatchObject({ via: "escalator", side: "center" });
  });

  it("lists entrances and QR stickers as start points", () => {
    expect(startZones(doc).map((s) => s.zone.id)).toEqual(["door"]);
  });
});
