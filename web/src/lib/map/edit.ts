// Pure edits of a map document for the editor (immutable: every function
// returns a new document, so undo/redo is a stack of documents).
import { newFloor, sortedFloors, type Floor, type MapDoc, type Marker, type Zone } from "./doc";
import { centroid, translate, type Point } from "./geometry";

let seq = 0;
/** Short unique id for new objects (document ids allow [A-Za-z0-9_-]). */
export function newId(prefix: string): string {
  seq = (seq + 1) % 1296;
  return `${prefix}${Date.now().toString(36)}${seq.toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}

export type Selection = { kind: "zone" | "marker" | "node"; id: string } | { kind: "outline" } | null;

export function mapFloor(doc: MapDoc, floorId: string, fn: (f: Floor) => Floor): MapDoc {
  return { floors: doc.floors.map((f) => (f.id === floorId ? fn(f) : f)) };
}

export const updateZone = (doc: MapDoc, floorId: string, zoneId: string, fn: (z: Zone) => Zone) =>
  mapFloor(doc, floorId, (f) => ({ ...f, zones: f.zones.map((z) => (z.id === zoneId ? fn(z) : z)) }));

export const updateMarker = (doc: MapDoc, floorId: string, id: string, fn: (m: Marker) => Marker) =>
  mapFloor(doc, floorId, (f) => ({ ...f, markers: f.markers.map((m) => (m.id === id ? fn(m) : m)) }));

export function moveNode(doc: MapDoc, floorId: string, id: string, p: Point): MapDoc {
  return mapFloor(doc, floorId, (f) => ({ ...f, paths: { ...f.paths, nodes: f.paths.nodes.map((n) => (n.id === id ? { ...n, x: p[0], y: p[1] } : n)) } }));
}

export function addNode(doc: MapDoc, floorId: string, p: Point, linkFrom: string | null): { doc: MapDoc; id: string } {
  const id = newId("n");
  const next = mapFloor(doc, floorId, (f) => ({
    ...f,
    paths: {
      nodes: [...f.paths.nodes, { id, x: p[0], y: p[1] }],
      edges: linkFrom && f.paths.nodes.some((n) => n.id === linkFrom) ? [...f.paths.edges, [linkFrom, id]] : f.paths.edges,
    },
  }));
  return { doc: next, id };
}

export function addEdge(doc: MapDoc, floorId: string, a: string, b: string): MapDoc {
  if (a === b) return doc;
  return mapFloor(doc, floorId, (f) => {
    const exists = f.paths.edges.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
    return exists ? f : { ...f, paths: { ...f.paths, edges: [...f.paths.edges, [a, b]] } };
  });
}

export function removeSelected(doc: MapDoc, floorId: string, sel: Selection): MapDoc {
  if (!sel || sel.kind === "outline") return doc;
  return mapFloor(doc, floorId, (f) => {
    if (sel.kind === "zone") return { ...f, zones: f.zones.filter((z) => z.id !== sel.id) };
    if (sel.kind === "marker") return { ...f, markers: f.markers.filter((m) => m.id !== sel.id) };
    return {
      ...f,
      paths: { nodes: f.paths.nodes.filter((n) => n.id !== sel.id), edges: f.paths.edges.filter(([a, b]) => a !== sel.id && b !== sel.id) },
    };
  });
}

/** Copy a zone or marker 2 m to the right and down; returns the new id. */
export function duplicate(doc: MapDoc, floorId: string, sel: Selection): { doc: MapDoc; sel: Selection } {
  const floor = doc.floors.find((f) => f.id === floorId);
  if (!floor || !sel || (sel.kind !== "zone" && sel.kind !== "marker")) return { doc, sel };
  const d = 2 * floor.unitsPerMeter;
  if (sel.kind === "zone") {
    const z = floor.zones.find((x) => x.id === sel.id);
    if (!z) return { doc, sel };
    const copy: Zone = { ...z, id: newId("z"), points: translate(z.points, d, d), storeId: null, door: z.door ? [z.door[0] + d, z.door[1] + d] : null };
    return { doc: mapFloor(doc, floorId, (f) => ({ ...f, zones: [...f.zones, copy] })), sel: { kind: "zone", id: copy.id } };
  }
  const m = floor.markers.find((x) => x.id === sel.id);
  if (!m) return { doc, sel };
  const copy: Marker = { ...m, id: newId("m"), x: m.x + d, y: m.y + d };
  return { doc: mapFloor(doc, floorId, (f) => ({ ...f, markers: [...f.markers, copy] })), sel: { kind: "marker", id: copy.id } };
}

/** New floor one level above the highest; its outline copies the floor below, if any. */
export function addFloor(doc: MapDoc): { doc: MapDoc; id: string } {
  const floors = sortedFloors(doc);
  const top = floors.at(-1);
  const level = top ? top.level + 1 : 1;
  const id = newId("f");
  const f = newFloor(id, level);
  const fresh: Floor = top
    ? { ...f, width: top.width, height: top.height, unitsPerMeter: top.unitsPerMeter, northDeg: top.northDeg, outline: top.outline.map((p) => [p[0], p[1]] as Point) }
    : f;
  return { doc: { floors: [...doc.floors, fresh] }, id };
}

export function removeFloor(doc: MapDoc, floorId: string): MapDoc {
  return { floors: doc.floors.filter((f) => f.id !== floorId) };
}

/** Swap levels with the neighbour above (+1) or below (-1). */
export function shiftFloor(doc: MapDoc, floorId: string, dir: 1 | -1): MapDoc {
  const floors = sortedFloors(doc);
  const i = floors.findIndex((f) => f.id === floorId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= floors.length) return doc;
  const a = floors[i];
  const b = floors[j];
  return { floors: doc.floors.map((f) => (f.id === a.id ? { ...f, level: b.level } : f.id === b.id ? { ...f, level: a.level } : f)) };
}

/** Rescale a floor after measuring: a line of `units` length is `meters` long. */
export const calibrate = (doc: MapDoc, floorId: string, units: number, meters: number) =>
  meters > 0 && units > 0 ? mapFloor(doc, floorId, (f) => ({ ...f, unitsPerMeter: Math.max(0.5, Math.min(500, units / meters)) })) : doc;

/** Zone label point (for lists and issue jumps). */
export const zoneCenter = (z: Zone) => centroid(z.points);
