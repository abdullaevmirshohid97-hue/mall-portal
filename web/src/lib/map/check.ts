// Map checks before publishing (F18): what the editor lists under "Tekshiruv".
// Errors block publishing; warnings are shown and the publisher writes a note.
import { isConnector, REACHABLE_TYPES, sortedFloors, type Floor, type MapDoc, type Zone } from "./doc";
import { dist, distToPolygon, polygonsOverlap, type Point } from "./geometry";

export type IssueCode =
  | "duplicateId"
  | "badEdge"
  | "unlinkedStore"
  | "storeTwice"
  | "unknownStore"
  | "overlap"
  | "notOnCorridor"
  | "corridorSplit"
  | "lonelyConnector"
  | "noOutline"
  | "duplicateLevel"
  | "noFloors";

export type Issue = {
  level: "error" | "warning";
  code: IssueCode;
  floorId?: string;
  zoneIds?: string[];
  /** Extra data for the message, e.g. the store unit or connector key. */
  detail?: string;
};

/** How far (in meters) a door may be from the nearest corridor node to count as connected. */
export const DOOR_REACH_M = 4;

/** Entry point of a zone: its door, else the boundary point closest to the corridor graph. */
export function doorOf(zone: Zone, floor: Floor): Point | null {
  if (zone.door) return zone.door;
  let best: Point | null = null;
  let bestD = Infinity;
  for (const n of floor.paths.nodes) {
    const d = distToPolygon([n.x, n.y], zone.points);
    if (d < bestD) {
      bestD = d;
      best = [n.x, n.y];
    }
  }
  return best;
}

/** Nearest corridor node to a point, with its distance. */
export function nearestNode(floor: Floor, p: Point): { id: string; d: number } | null {
  let best: { id: string; d: number } | null = null;
  for (const n of floor.paths.nodes) {
    const d = dist(p, [n.x, n.y]);
    if (!best || d < best.d) best = { id: n.id, d };
  }
  return best;
}

/** Corridor graph components: node id -> component number. */
export function components(floor: Floor): Map<string, number> {
  const adj = new Map<string, string[]>();
  for (const n of floor.paths.nodes) adj.set(n.id, []);
  for (const [a, b] of floor.paths.edges) {
    adj.get(a)?.push(b);
    adj.get(b)?.push(a);
  }
  const comp = new Map<string, number>();
  let c = 0;
  for (const start of adj.keys()) {
    if (comp.has(start)) continue;
    const stack = [start];
    comp.set(start, c);
    while (stack.length) {
      const cur = stack.pop()!;
      for (const next of adj.get(cur) ?? []) {
        if (!comp.has(next)) {
          comp.set(next, c);
          stack.push(next);
        }
      }
    }
    c++;
  }
  return comp;
}

/** Which corridor node a zone attaches to, if any within reach. */
export function attachNode(zone: Zone, floor: Floor): string | null {
  const reach = DOOR_REACH_M * floor.unitsPerMeter;
  let best: { id: string; d: number } | null = null;
  for (const n of floor.paths.nodes) {
    const p: Point = [n.x, n.y];
    const d = zone.door ? dist(zone.door, p) : distToPolygon(p, zone.points);
    if (d <= reach && (!best || d < best.d)) best = { id: n.id, d };
  }
  return best?.id ?? null;
}

/**
 * @param storeIds stores that exist (any status); a zone linked to a missing one is an error.
 */
export function checkMap(doc: MapDoc, storeIds?: ReadonlySet<string>): Issue[] {
  const issues: Issue[] = [];
  if (!doc.floors.length) issues.push({ level: "error", code: "noFloors" });

  const levels = new Map<number, string>();
  const ids = new Set<string>();
  const storeZones = new Map<string, { floorId: string; zoneId: string }>();
  const connectors = new Map<string, Set<number>>();

  for (const floor of sortedFloors(doc)) {
    const fid = floor.id;
    const dup = (x: string) => {
      if (ids.has(x)) issues.push({ level: "error", code: "duplicateId", floorId: fid, detail: x });
      ids.add(x);
    };
    dup(fid);
    if (levels.has(floor.level)) issues.push({ level: "error", code: "duplicateLevel", floorId: fid, detail: String(floor.level) });
    levels.set(floor.level, fid);
    if (floor.outline.length < 3) issues.push({ level: "warning", code: "noOutline", floorId: fid });

    floor.zones.forEach((z) => dup(z.id));
    floor.markers.forEach((m) => dup(m.id));
    const nodeIds = new Set<string>();
    floor.paths.nodes.forEach((n) => {
      dup(n.id);
      nodeIds.add(n.id);
    });
    for (const [a, b] of floor.paths.edges) {
      if (!nodeIds.has(a) || !nodeIds.has(b) || a === b) issues.push({ level: "error", code: "badEdge", floorId: fid, detail: `${a}-${b}` });
    }

    for (const z of floor.zones) {
      if (z.type === "store") {
        if (!z.storeId) issues.push({ level: "warning", code: "unlinkedStore", floorId: fid, zoneIds: [z.id] });
        else {
          if (storeIds && !storeIds.has(z.storeId)) issues.push({ level: "error", code: "unknownStore", floorId: fid, zoneIds: [z.id] });
          const prev = storeZones.get(z.storeId);
          if (prev) issues.push({ level: "warning", code: "storeTwice", floorId: fid, zoneIds: [prev.zoneId, z.id] });
          else storeZones.set(z.storeId, { floorId: fid, zoneId: z.id });
        }
      }
      if (isConnector(z.type) && z.connector) {
        const set = connectors.get(`${z.type}:${z.connector}`) ?? new Set<number>();
        set.add(floor.level);
        connectors.set(`${z.type}:${z.connector}`, set);
      }
    }

    // Overlaps between solid zones (QR points sit on top of corridors: skip them).
    const solid = floor.zones.filter((z) => z.type !== "qr");
    for (let i = 0; i < solid.length; i++) {
      for (let j = i + 1; j < solid.length; j++) {
        if (polygonsOverlap(solid[i].points, solid[j].points)) {
          issues.push({ level: "warning", code: "overlap", floorId: fid, zoneIds: [solid[i].id, solid[j].id] });
        }
      }
    }

    // Reachability: each zone a visitor walks to must touch the corridor graph,
    // and all of them should sit on one connected corridor network.
    const comp = components(floor);
    const reached = new Set<number>();
    for (const z of floor.zones) {
      if (!REACHABLE_TYPES.includes(z.type)) continue;
      const node = attachNode(z, floor);
      if (!node) issues.push({ level: "warning", code: "notOnCorridor", floorId: fid, zoneIds: [z.id] });
      else reached.add(comp.get(node)!);
    }
    if (reached.size > 1) issues.push({ level: "warning", code: "corridorSplit", floorId: fid, detail: String(reached.size) });
  }

  for (const [key, levelsOf] of connectors) {
    if (levelsOf.size < 2) issues.push({ level: "warning", code: "lonelyConnector", detail: key.split(":")[1] });
  }
  for (const floor of doc.floors) {
    for (const z of floor.zones) {
      if (isConnector(z.type) && !z.connector) issues.push({ level: "warning", code: "lonelyConnector", floorId: floor.id, zoneIds: [z.id] });
    }
  }
  return issues;
}

export const hasErrors = (issues: readonly Issue[]) => issues.some((i) => i.level === "error");
