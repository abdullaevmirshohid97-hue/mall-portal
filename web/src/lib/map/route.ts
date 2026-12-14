// Shortest route through the map document (Stage 3D; PRD F5). Pure: shared by
// the public map, the kiosk and tests.
//
// The graph: corridor nodes of every floor (edges = hand-drawn corridors),
// each reachable zone hooked to its nearest corridor node (DOOR_REACH_M),
// and connector zones with the same `connector` key linked across floors.
// Costs are seconds, so a lift's wait and an escalator ride compare fairly
// with walking. Dijkstra over a few hundred nodes is instant; no heap needed.
import { DOOR_REACH_M } from "./check";
import { isConnector, type Floor, type MapDoc, type Zone } from "./doc";
import { centroid, closestOnPolygon, dist, sideOf, type Point, type Side } from "./geometry";

export const WALK_M_PER_S = 1.2;
/** Seconds for a connector ride: lifts wait once, then move fast; escalators and stairs cost per floor. */
export const RIDE = {
  lift: { wait: 30, perFloor: 6 },
  escalator: { wait: 0, perFloor: 20 },
  stairs: { wait: 0, perFloor: 28 },
} as const;

export type Via = keyof typeof RIDE;
export type RouteOptions = { onlyLift?: boolean };
export type Step =
  | { kind: "walk"; floorId: string; level: number; meters: number; side: Side }
  | { kind: "ride"; via: Via; side: Side | "center"; fromLevel: number; toLevel: number; toFloorId: string }
  | { kind: "arrive"; floorId: string; zoneId: string };
export type Leg = { floorId: string; points: Point[] };
export type Route = { legs: Leg[]; steps: Step[]; meters: number; seconds: number };

type GNode = { key: string; floor: Floor; p: Point; zone?: Zone };
type GEdge = { to: string; s: number; ride?: Via };

const nodeKey = (f: Floor, id: string) => `${f.id}:n:${id}`;
const zoneKey = (f: Floor, id: string) => `${f.id}:z:${id}`;

/** Where a zone meets its corridor node: the drawn door, or the wall point nearest the node. */
function doorPoint(zone: Zone, node: Point): Point {
  return zone.door ?? closestOnPolygon(node, zone.points);
}

function buildGraph(doc: MapDoc, opts: RouteOptions) {
  const nodes = new Map<string, GNode>();
  const edges = new Map<string, GEdge[]>();
  const link = (a: string, b: string, s: number, ride?: Via) => {
    edges.get(a)!.push({ to: b, s, ride });
    edges.get(b)!.push({ to: a, s, ride });
  };
  const add = (n: GNode) => {
    nodes.set(n.key, n);
    edges.set(n.key, []);
  };

  for (const f of doc.floors) {
    const m = f.unitsPerMeter;
    for (const n of f.paths.nodes) add({ key: nodeKey(f, n.id), floor: f, p: [n.x, n.y] });
    for (const [a, b] of f.paths.edges) {
      const na = nodes.get(nodeKey(f, a));
      const nb = nodes.get(nodeKey(f, b));
      if (na && nb) link(na.key, nb.key, dist(na.p, nb.p) / m / WALK_M_PER_S);
    }
    const reach = DOOR_REACH_M * m;
    for (const z of f.zones) {
      if (z.type === "empty" || z.type === "parking") continue;
      let best: { key: string; p: Point; d: number } | null = null;
      for (const n of f.paths.nodes) {
        const p: Point = [n.x, n.y];
        const d = dist(p, doorPoint(z, p));
        if (d <= reach && (!best || d < best.d)) best = { key: nodeKey(f, n.id), p, d };
      }
      if (!best) continue;
      const door = doorPoint(z, best.p);
      add({ key: zoneKey(f, z.id), floor: f, p: door, zone: z });
      link(zoneKey(f, z.id), best.key, best.d / m / WALK_M_PER_S);
    }
  }

  // Connectors: lifts reach every floor they stop at; escalators and stairs go one floor at a time.
  const groups = new Map<string, { f: Floor; z: Zone }[]>();
  for (const f of doc.floors)
    for (const z of f.zones)
      if (isConnector(z.type) && z.connector && nodes.has(zoneKey(f, z.id))) {
        if (opts.onlyLift && z.type !== "lift") continue;
        const k = `${z.type}:${z.connector}`;
        groups.set(k, [...(groups.get(k) ?? []), { f, z }]);
      }
  for (const list of groups.values()) {
    const via = list[0].z.type as Via;
    const cost = RIDE[via];
    const levels = [...new Set(list.map((x) => x.f.level))].sort((a, b) => a - b);
    for (const a of list)
      for (const b of list) {
        if (b.f.level <= a.f.level) continue;
        // Escalators and stairs only reach the next floor that has one; a lift reaches them all.
        if (via !== "lift" && levels[levels.indexOf(a.f.level) + 1] !== b.f.level) continue;
        const floors = b.f.level - a.f.level;
        link(zoneKey(a.f, a.z.id), zoneKey(b.f, b.z.id), cost.wait + cost.perFloor * floors, via);
      }
  }
  return { nodes, edges };
}

function dijkstra(edges: Map<string, GEdge[]>, from: string, to: string, blocked: (key: string) => boolean) {
  const best = new Map<string, number>([[from, 0]]);
  const prev = new Map<string, { key: string; ride?: Via }>();
  const done = new Set<string>();
  for (;;) {
    let cur: string | null = null;
    let curS = Infinity;
    for (const [k, s] of best) if (!done.has(k) && s < curS) [cur, curS] = [k, s];
    if (cur === null) return null;
    if (cur === to) break;
    done.add(cur);
    for (const e of edges.get(cur) ?? []) {
      // Pass through corridors and connectors, never through a shop.
      if (e.to !== to && blocked(e.to)) continue;
      const s = curS + e.s;
      if (s < (best.get(e.to) ?? Infinity)) {
        best.set(e.to, s);
        prev.set(e.to, { key: cur, ride: e.ride });
      }
    }
  }
  const path: { key: string; ride?: Via }[] = [{ key: to }];
  for (let k = to; k !== from; ) {
    const p = prev.get(k)!;
    path[0].ride = p.ride;
    path.unshift({ key: p.key });
    k = p.key;
  }
  return { path, seconds: best.get(to)! };
}

/**
 * The fastest route from one zone to another (ids are unique across the
 * document), or null when they are not connected.
 */
export function findRoute(doc: MapDoc, fromZoneId: string, toZoneId: string, opts: RouteOptions = {}): Route | null {
  const { nodes, edges } = buildGraph(doc, opts);
  const keyOf = (zoneId: string) => [...nodes.values()].find((n) => n.zone?.id === zoneId)?.key;
  const from = keyOf(fromZoneId);
  const to = keyOf(toZoneId);
  if (!from || !to) return null;
  const blocked = (key: string) => {
    const z = nodes.get(key)?.zone;
    return !!z && !isConnector(z.type);
  };
  const found = from === to ? { path: [{ key: from }], seconds: 0 } : dijkstra(edges, from, to, blocked);
  if (!found) return null;

  // Cut the path into one leg per floor visit; a ride ends a leg.
  const legs: Leg[] = [];
  const steps: Step[] = [];
  let meters = 0;
  let leg: { floor: Floor; points: Point[] } | null = null;
  const closeLeg = () => {
    if (!leg) return;
    let m = 0;
    for (let i = 1; i < leg.points.length; i++) m += dist(leg.points[i - 1], leg.points[i]) / leg.floor.unitsPerMeter;
    if (leg.points.length > 1) legs.push({ floorId: leg.floor.id, points: leg.points });
    meters += m;
    const a = leg.points[0];
    const b = leg.points[leg.points.length - 1];
    if (m >= 1) steps.push({ kind: "walk", floorId: leg.floor.id, level: leg.floor.level, meters: Math.round(m), side: sideOf(b[0] - a[0], b[1] - a[1], leg.floor.northDeg) });
  };
  let prev: GNode | null = null;
  for (const step of found.path) {
    const n = nodes.get(step.key)!;
    if (step.ride && leg && prev?.zone) {
      closeLeg();
      const last = steps[steps.length - 1];
      if (last?.kind === "ride" && last.via === step.ride && last.toLevel === leg.floor.level) {
        // Escalator 1→2 then 2→3 reads as one ride 1→3.
        last.toLevel = n.floor.level;
        last.toFloorId = n.floor.id;
      } else {
        const [cx, cy] = centroid(prev.zone.points);
        const dx = cx - leg.floor.width / 2;
        const dy = cy - leg.floor.height / 2;
        // Near the middle of the floor it is "the central escalator", not an eastern one.
        const central = Math.abs(dx) < leg.floor.width * 0.12 && Math.abs(dy) < leg.floor.height * 0.2;
        steps.push({
          kind: "ride",
          via: step.ride,
          side: central ? "center" : sideOf(dx, dy, leg.floor.northDeg),
          fromLevel: leg.floor.level,
          toLevel: n.floor.level,
          toFloorId: n.floor.id,
        });
      }
      leg = null;
    }
    if (!leg) leg = { floor: n.floor, points: [] };
    leg.points.push(n.p);
    prev = n;
  }
  closeLeg();
  steps.push({ kind: "arrive", floorId: nodes.get(to)!.floor.id, zoneId: toZoneId });
  return { legs, steps, meters: Math.round(meters), seconds: Math.round(found.seconds) };
}

/** Zones a route can start from: entrances and QR stickers, lowest floor first. */
export function startZones(doc: MapDoc): { floor: Floor; zone: Zone }[] {
  return [...doc.floors]
    .sort((a, b) => a.level - b.level)
    .flatMap((floor) => floor.zones.filter((z) => z.type === "entrance" || z.type === "qr").map((zone) => ({ floor, zone })));
}
