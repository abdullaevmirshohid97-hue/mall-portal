// Plane geometry for the floor map (Stage 3, F18). Pure functions, no DOM:
// the editor, the checks, routing and the server all use the same math.
// Coordinates are floor units; meters = units / floor.unitsPerMeter.

export type Point = [number, number];

export const round = (n: number, digits = 1) => {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
};

/** Signed area (shoelace). Positive = counter-clockwise in a y-down screen space. */
export function signedArea(poly: readonly Point[]): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % poly.length];
    a += x1 * y2 - x2 * y1;
  }
  return a / 2;
}

export const area = (poly: readonly Point[]) => Math.abs(signedArea(poly));

/** Area centroid; falls back to the vertex average for degenerate polygons. */
export function centroid(poly: readonly Point[]): Point {
  const a = signedArea(poly);
  if (Math.abs(a) < 1e-9) {
    const n = poly.length || 1;
    return [poly.reduce((s, p) => s + p[0], 0) / n, poly.reduce((s, p) => s + p[1], 0) / n];
  }
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % poly.length];
    const f = x1 * y2 - x2 * y1;
    cx += (x1 + x2) * f;
    cy += (y1 + y2) * f;
  }
  return [cx / (6 * a), cy / (6 * a)];
}

export type Box = { x: number; y: number; w: number; h: number };

export function bbox(points: readonly Point[]): Box {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of points) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  if (!points.length) return { x: 0, y: 0, w: 0, h: 0 };
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

const EPS = 1e-9;

function onSegment(p: Point, a: Point, b: Point): boolean {
  const cross = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  if (Math.abs(cross) > 1e-7 * Math.max(1, Math.hypot(b[0] - a[0], b[1] - a[1]))) return false;
  return (
    p[0] >= Math.min(a[0], b[0]) - EPS && p[0] <= Math.max(a[0], b[0]) + EPS &&
    p[1] >= Math.min(a[1], b[1]) - EPS && p[1] <= Math.max(a[1], b[1]) + EPS
  );
}

export function onBoundary(p: Point, poly: readonly Point[]): boolean {
  for (let i = 0; i < poly.length; i++) if (onSegment(p, poly[i], poly[(i + 1) % poly.length])) return true;
  return false;
}

/** Strictly inside (points on the boundary are not inside). Ray casting. */
export function insideStrict(p: Point, poly: readonly Point[]): boolean {
  if (poly.length < 3 || onBoundary(p, poly)) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Inside or on the boundary — for clicks and hit tests. */
export const insideOrOn = (p: Point, poly: readonly Point[]) => onBoundary(p, poly) || insideStrict(p, poly);

const orient = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

/** Proper crossing: the segments cross at one interior point (touching or collinear does not count). */
export function segmentsCross(a: Point, b: Point, c: Point, d: Point): boolean {
  const d1 = orient(c, d, a);
  const d2 = orient(c, d, b);
  const d3 = orient(a, b, c);
  const d4 = orient(a, b, d);
  return ((d1 > EPS && d2 < -EPS) || (d1 < -EPS && d2 > EPS)) && ((d3 > EPS && d4 < -EPS) || (d3 < -EPS && d4 > EPS));
}

/**
 * Do two zones overlap with positive area? Shared walls and touching corners
 * are fine (neighbouring shops share a wall). Checks crossing edges, a vertex
 * strictly inside the other polygon, and the centroids (identical shapes).
 */
export function polygonsOverlap(a: readonly Point[], b: readonly Point[]): boolean {
  const ba = bbox(a);
  const bb = bbox(b);
  if (ba.x + ba.w <= bb.x + EPS || bb.x + bb.w <= ba.x + EPS || ba.y + ba.h <= bb.y + EPS || bb.y + bb.h <= ba.y + EPS) return false;
  for (let i = 0; i < a.length; i++) {
    for (let j = 0; j < b.length; j++) {
      if (segmentsCross(a[i], a[(i + 1) % a.length], b[j], b[(j + 1) % b.length])) return true;
    }
  }
  if (a.some((p) => insideStrict(p, b)) || b.some((p) => insideStrict(p, a))) return true;
  return insideStrict(centroid(a), b) || insideStrict(centroid(b), a);
}

export const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Closest point on segment ab to p. */
export function closestOnSegment(p: Point, a: Point, b: Point): Point {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  if (len2 < EPS) return a;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return [a[0] + t * dx, a[1] + t * dy];
}

/** Closest point on the polygon boundary to p. */
export function closestOnPolygon(p: Point, poly: readonly Point[]): Point {
  let best: Point = poly[0] ?? p;
  let bestD = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const q = closestOnSegment(p, poly[i], poly[(i + 1) % poly.length]);
    const d = dist(p, q);
    if (d < bestD) {
      bestD = d;
      best = q;
    }
  }
  return best;
}

export const distToPolygon = (p: Point, poly: readonly Point[]) =>
  insideOrOn(p, poly) ? 0 : dist(p, closestOnPolygon(p, poly));

// ------------------------------------------------------------ transforms

export const translate = (poly: readonly Point[], dx: number, dy: number): Point[] =>
  poly.map(([x, y]) => [x + dx, y + dy]);

/** Rotate around a center by degrees (positive = clockwise on a y-down screen). */
export function rotate(poly: readonly Point[], deg: number, center: Point = centroid(poly)): Point[] {
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return poly.map(([x, y]) => {
    const dx = x - center[0];
    const dy = y - center[1];
    return [center[0] + dx * c - dy * s, center[1] + dx * s + dy * c];
  });
}

/** Map every point from one box onto another (resize by a handle). */
export function fitToBox(poly: readonly Point[], from: Box, to: Box): Point[] {
  const sx = from.w > EPS ? to.w / from.w : 1;
  const sy = from.h > EPS ? to.h / from.h : 1;
  return poly.map(([x, y]) => [to.x + (x - from.x) * sx, to.y + (y - from.y) * sy]);
}

export const rect = (x: number, y: number, w: number, h: number): Point[] => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
];

export const snap = (n: number, step: number) => (step > 0 ? Math.round(n / step) * step : n);

/** Compass word for a direction vector, given where north points on the plan (degrees clockwise from "up"). */
export type Side = "north" | "east" | "south" | "west";
export function sideOf(dx: number, dy: number, northDeg: number): Side {
  // Screen angle clockwise from "up", then relative to north.
  const screen = (Math.atan2(dx, -dy) * 180) / Math.PI;
  const rel = (((screen - northDeg) % 360) + 360) % 360;
  if (rel < 45 || rel >= 315) return "north";
  if (rel < 135) return "east";
  if (rel < 225) return "south";
  return "west";
}
