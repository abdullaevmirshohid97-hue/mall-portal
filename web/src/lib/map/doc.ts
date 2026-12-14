// The map document (Stage 3, F18): one JSON value per map version holds every
// floor with its outline, zones, markers and corridor graph. The editor edits a
// draft document; publishing freezes it. The server validates every save with
// this schema, so a hand-made request cannot store anything else.
import { z } from "zod";
import type { Point } from "./geometry";

export const ZONE_TYPES = ["store", "empty", "service", "entrance", "lift", "escalator", "stairs", "qr", "parking"] as const;
export type ZoneType = (typeof ZONE_TYPES)[number];

/** Zones that connect floors: the same `connector` key on two floors links them. */
export const CONNECTOR_TYPES = ["lift", "escalator", "stairs"] as const satisfies readonly ZoneType[];
export const isConnector = (t: ZoneType): t is (typeof CONNECTOR_TYPES)[number] =>
  (CONNECTOR_TYPES as readonly string[]).includes(t);

/** Zones a visitor walks to, so they must touch the corridor graph. */
export const REACHABLE_TYPES: readonly ZoneType[] = ["store", "service", "entrance", "lift", "escalator", "stairs", "qr"];

export const MARKER_KINDS = ["wc", "info", "prayer", "atm", "kids", "cafe", "firstaid", "parking", "plant", "fountain", "logo", "text"] as const;
export type MarkerKind = (typeof MARKER_KINDS)[number];

export const LIMITS = {
  floors: 60,
  zonesPerFloor: 600,
  markersPerFloor: 600,
  nodesPerFloor: 3000,
  edgesPerFloor: 6000,
  pointsPerZone: 64,
  pointsPerOutline: 200,
  size: 20000,
} as const;

const id = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/);
const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
const coord = z.number().finite().min(-LIMITS.size).max(LIMITS.size * 2);
const point = z.tuple([coord, coord]);
const label = z
  .object({ uz: z.string().max(60).optional(), cy: z.string().max(60).optional(), ru: z.string().max(60).optional() })
  .strict();

const zone = z
  .object({
    id,
    type: z.enum(ZONE_TYPES),
    points: z.array(point).min(3).max(LIMITS.pointsPerZone),
    storeId: uuid.nullable().optional(),
    label: label.optional(),
    /** Where the route enters the zone; defaults to the boundary point nearest the corridor. */
    door: point.nullable().optional(),
    /** Lift/escalator/stairs: same key on several floors = one shaft or flight. */
    connector: z.string().regex(/^[a-z0-9-]{1,32}$/).nullable().optional(),
  })
  .strict();

const marker = z
  .object({
    id,
    kind: z.enum(MARKER_KINDS),
    x: coord,
    y: coord,
    size: z.number().min(8).max(600),
    rotation: z.number().min(-360).max(360).default(0),
    text: z.string().max(40).optional(),
    storeId: uuid.nullable().optional(),
  })
  .strict();

const floor = z
  .object({
    id,
    name: label,
    /** Building level: B1 = -1, ground = 1. Sorting uses `level`, the label is free. */
    level: z.number().int().min(-10).max(200),
    width: z.number().min(100).max(LIMITS.size),
    height: z.number().min(100).max(LIMITS.size),
    unitsPerMeter: z.number().min(0.5).max(500),
    /** Where north points on the plan, degrees clockwise from "up". */
    northDeg: z.number().min(0).max(359.99),
    outline: z.array(point).max(LIMITS.pointsPerOutline),
    background: z
      .object({ url: z.string().regex(/^(?!.*\.\.)(?!.*\/\/)\/media\/[A-Za-z0-9/_.-]{1,200}$/), opacity: z.number().min(0).max(1) })
      .strict()
      .nullable()
      .optional(),
    zones: z.array(zone).max(LIMITS.zonesPerFloor),
    markers: z.array(marker).max(LIMITS.markersPerFloor),
    paths: z
      .object({
        nodes: z.array(z.object({ id, x: coord, y: coord }).strict()).max(LIMITS.nodesPerFloor),
        edges: z.array(z.tuple([id, id])).max(LIMITS.edgesPerFloor),
      })
      .strict(),
  })
  .strict();

export const mapDocSchema = z.object({ floors: z.array(floor).max(LIMITS.floors) }).strict();

export type MapDoc = z.infer<typeof mapDocSchema>;
export type Floor = MapDoc["floors"][number];
export type Zone = Floor["zones"][number];
export type Marker = Floor["markers"][number];
export type PathNode = Floor["paths"]["nodes"][number];
export type { Point };

export const EMPTY_DOC: MapDoc = { floors: [] };

export function parseMapDoc(input: unknown): { ok: true; doc: MapDoc } | { ok: false; error: string } {
  const r = mapDocSchema.safeParse(input);
  if (!r.success) {
    const issue = r.error.issues[0];
    return { ok: false, error: `${issue.path.join(".")}: ${issue.message}` };
  }
  return { ok: true, doc: r.data };
}

/** Floors in building order (level, then name), the order every view shows them in. */
export const sortedFloors = (doc: MapDoc) => [...doc.floors].sort((a, b) => a.level - b.level);

/** Short default label of a floor: "B1" for basements, the number otherwise. */
export const levelLabel = (level: number) => (level < 1 ? `B${1 - level}` : String(level));

export function newFloor(id: string, level: number): Floor {
  const w = 1200;
  const h = 760;
  return {
    id,
    name: { uz: `${levelLabel(level)}-qavat`, cy: `${levelLabel(level)}-қават`, ru: `${levelLabel(level)} этаж` },
    level,
    width: w,
    height: h,
    unitsPerMeter: 10,
    northDeg: 0,
    outline: [
      [40, 40],
      [w - 40, 40],
      [w - 40, h - 40],
      [40, h - 40],
    ],
    background: null,
    zones: [],
    markers: [],
    paths: { nodes: [], edges: [] },
  };
}
