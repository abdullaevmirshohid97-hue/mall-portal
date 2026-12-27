"use client";
// The map editor (Stage 3 A, F18): the superadmin or content manager draws each
// floor from scratch — outline, shops, lifts, stairs, escalators, icons and the
// corridor graph — then publishes. Everything is one JSON document; this
// component keeps it in memory with undo/redo and autosaves the draft.
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { pickText, type TextLocale } from "@/lib/catalog";
import { checkMap, hasErrors, type Issue } from "@/lib/map/check";
import { isConnector, MARKER_KINDS, sortedFloors, type Floor, type MapDoc, type MarkerKind, type ZoneType } from "@/lib/map/doc";
import {
  addEdge,
  addFloor,
  addNode,
  calibrate,
  duplicate,
  mapFloor,
  moveNode,
  newId,
  removeFloor,
  removeSelected,
  shiftFloor,
  updateMarker,
  updateZone,
  type Selection,
} from "@/lib/map/edit";
import { area, bbox, centroid, closestOnPolygon, dist, fitToBox, insideOrOn, rect, rotate, round, snap, translate, type Box, type Point } from "@/lib/map/geometry";
import { searchKey } from "@/lib/search";
import { openDraftAction, publishDraftAction, saveDraftAction } from "@/server/map-actions";
import { FloorArt, type StoreInfo } from "@/components/map/FloorArt";
import { GlyphIcon } from "@/components/map/icons";

export type EditorStore = StoreInfo & { status: string; categories: unknown[] };
export type EditorProps = {
  locale: TextLocale;
  draftId: string;
  number: number;
  revision: number;
  doc: MapDoc;
  publishedNumber: number | null;
  stores: EditorStore[];
  canEdit: boolean;
  canPublish: boolean;
};

type Tool = "select" | "rect" | "poly" | "path" | "marker" | "measure" | "door";
type View = { x: number; y: number; w: number; h: number };
type Drag =
  | { mode: "pan"; sx: number; sy: number; view: View }
  | { mode: "move"; base: MapDoc; start: Point }
  | { mode: "resize"; base: MapDoc; handle: number; box: Box; points: Point[] }
  | { mode: "rotate"; base: MapDoc; center: Point; a0: number; points: Point[] }
  | { mode: "vertex"; base: MapDoc; index: number; outline: boolean }
  | { mode: "rect"; start: Point; now: Point }
  | { mode: "measure"; start: Point; now: Point }
  | { mode: "node"; base: MapDoc; id: string };

const ZONE_TOOLS: ZoneType[] = ["store", "service", "entrance", "lift", "stairs", "escalator", "qr", "parking", "empty"];
const MARKER_TOOLS: MarkerKind[] = MARKER_KINDS.filter((k) => k !== "logo") as MarkerKind[];
const HANDLES: [number, number][] = [[0, 0], [0.5, 0], [1, 0], [1, 0.5], [1, 1], [0.5, 1], [0, 1], [0, 0.5]];
const SAVE_DELAY = 1800;

const markerSize = (kind: MarkerKind, u: number) => (kind === "plant" ? 2.6 : kind === "fountain" ? 8 : kind === "text" ? 3 : kind === "logo" ? 5 : 2.4) * u;

function fitView(f: Floor): View {
  const pad = Math.max(f.width, f.height) * 0.04;
  return { x: -pad, y: -pad, w: f.width + 2 * pad, h: f.height + 2 * pad };
}

export function MapEditor(props: EditorProps) {
  const t = useTranslations("map");
  const router = useRouter();
  const { locale, stores, canEdit, canPublish } = props;

  // ---------------------------------------------------------------- document + history
  const [doc, setDoc] = useState<MapDoc>(props.doc);
  const [past, setPast] = useState<MapDoc[]>([]);
  const [future, setFuture] = useState<MapDoc[]>([]);
  const commit = useCallback((next: MapDoc, base?: MapDoc) => {
    setDoc((cur) => {
      const before = base ?? cur;
      if (before !== next) {
        setPast((p) => [...p.slice(-99), before]);
        setFuture([]);
      }
      return next;
    });
  }, []);
  const undo = useCallback(() => {
    setPast((p) => {
      if (!p.length) return p;
      const prev = p[p.length - 1];
      setDoc((cur) => {
        setFuture((f) => [cur, ...f]);
        return prev;
      });
      return p.slice(0, -1);
    });
  }, []);
  const redo = useCallback(() => {
    setFuture((f) => {
      if (!f.length) return f;
      const [next, ...rest] = f;
      setDoc((cur) => {
        setPast((p) => [...p, cur]);
        return next;
      });
      return rest;
    });
  }, []);

  const floors = useMemo(() => sortedFloors(doc), [doc]);
  const [floorId, setFloorId] = useState<string | null>(floors[0]?.id ?? null);
  const floor = floors.find((f) => f.id === floorId) ?? floors[0] ?? null;
  const u = floor?.unitsPerMeter ?? 10;

  // ---------------------------------------------------------------- selection, tools, view
  const [sel, setSel] = useState<Selection>(null);
  const [tool, setTool] = useState<Tool>("select");
  const [zoneType, setZoneType] = useState<ZoneType>("store");
  const [markerKind, setMarkerKind] = useState<MarkerKind>("wc");
  const [polyDraft, setPolyDraft] = useState<Point[]>([]);
  const [lastNode, setLastNode] = useState<string | null>(null);
  const [measured, setMeasured] = useState<number | null>(null);
  const [view, setView] = useState<View>(() => (floor ? fitView(floor) : { x: 0, y: 0, w: 1200, h: 760 }));
  const [drag, setDrag] = useState<Drag | null>(null);
  const [hover, setHover] = useState<Point | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; view: View; mid: Point } | null>(null);

  const selectFloor = (id: string) => {
    setFloorId(id);
    setSel(null);
    setPolyDraft([]);
    setLastNode(null);
    const f = doc.floors.find((x) => x.id === id);
    if (f) setView(fitView(f));
  };

  const storeMap = useMemo(() => new Map(stores.map((s) => [s.id, s])), [stores]);
  const storeIds = useMemo(() => new Set(stores.map((s) => s.id)), [stores]);
  const issues = useMemo(() => checkMap(doc, storeIds), [doc, storeIds]);

  // ---------------------------------------------------------------- saving
  const [revision, setRevision] = useState(props.revision);
  const [saveState, setSaveState] = useState<"saved" | "dirty" | "saving" | "stale" | "failed">("saved");
  const savedDoc = useRef(props.doc);
  // Same as savedDoc.current, as state so the render can compare against it.
  const [savedView, setSavedView] = useState(props.doc);
  const revRef = useRef(props.revision);
  const saving = useRef(false);

  const save = useCallback(async (current: MapDoc) => {
    if (!canEdit || saving.current || current === savedDoc.current) return;
    saving.current = true;
    setSaveState("saving");
    try {
      const res = await saveDraftAction(props.draftId, revRef.current, current);
      if (res.ok) {
        revRef.current = res.revision;
        setRevision(res.revision);
        savedDoc.current = current;
        setSavedView(current);
        setSaveState("saved");
      } else setSaveState(res.error === "stale" || res.error === "notDraft" ? "stale" : "failed");
    } catch {
      setSaveState("failed");
    } finally {
      saving.current = false;
    }
  }, [canEdit, props.draftId]);

  const dirty = doc !== savedView;
  useEffect(() => {
    if (!dirty || drag || saveState === "stale") return;
    const timer = window.setTimeout(() => void save(doc), SAVE_DELAY);
    return () => window.clearTimeout(timer);
  }, [doc, dirty, drag, save, saveState]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (doc !== savedDoc.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [doc]);

  // ---------------------------------------------------------------- geometry helpers
  const toFloor = useCallback((clientX: number, clientY: number): Point => {
    const svg = svgRef.current;
    if (!svg) return [0, 0];
    const m = svg.getScreenCTM();
    if (!m) return [0, 0];
    const p = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
    return [p.x, p.y];
  }, []);
  // Canvas size in CSS pixels, so handles keep the same on-screen size at any zoom.
  const [box, setBox] = useState({ w: 1000, h: 640 });
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const ro = new ResizeObserver(([e]) => setBox({ w: Math.max(1, e.contentRect.width), h: Math.max(1, e.contentRect.height) }));
    ro.observe(svg);
    return () => ro.disconnect();
  }, [floorId]);
  const unitsPerPx = () => Math.max(view.w / box.w, view.h / box.h);
  const grid = (p: Point, free: boolean): Point => (free ? p : [snap(p[0], u / 2), snap(p[1], u / 2)]);

  const selectedZone = floor && sel?.kind === "zone" ? floor.zones.find((z) => z.id === sel.id) ?? null : null;
  const selectedMarker = floor && sel?.kind === "marker" ? floor.markers.find((m) => m.id === sel.id) ?? null : null;
  const selectedNode = floor && sel?.kind === "node" ? floor.paths.nodes.find((n) => n.id === sel.id) ?? null : null;
  const editingPoints = selectedZone?.points ?? (sel?.kind === "outline" ? floor?.outline ?? null : null);

  /** Topmost thing under a point: marker, node, zone (connectors and QR above shops). */
  const hitTest = (p: Point, tol: number): Selection => {
    if (!floor) return null;
    for (const m of [...floor.markers].reverse()) if (dist(p, [m.x, m.y]) <= Math.max(m.size / 2, tol)) return { kind: "marker", id: m.id };
    for (const n of floor.paths.nodes) if (dist(p, [n.x, n.y]) <= tol * 1.2) return { kind: "node", id: n.id };
    const order = (type: ZoneType) => (type === "qr" ? 2 : type === "store" || type === "empty" ? 0 : 1);
    const zones = [...floor.zones].sort((a, b) => order(b.type) - order(a.type));
    for (const z of zones) if (insideOrOn(p, z.points)) return { kind: "zone", id: z.id };
    return null;
  };

  const setSelPoints = (base: MapDoc, pts: Point[]) => {
    if (!floor) return base;
    if (sel?.kind === "outline") return mapFloor(base, floor.id, (f) => ({ ...f, outline: pts }));
    if (sel?.kind === "zone") return updateZone(base, floor.id, sel.id, (z) => ({ ...z, points: pts }));
    return base;
  };

  // ---------------------------------------------------------------- pointer handling
  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!floor) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), view, mid: toFloor((a.x + b.x) / 2, (a.y + b.y) / 2) };
      setDrag(null);
      return;
    }
    const raw = toFloor(e.clientX, e.clientY);
    const free = e.altKey;
    const p = grid(raw, free);
    const tol = 10 * unitsPerPx();
    const handle = (e.target as Element).closest?.("[data-h]")?.getAttribute("data-h");

    if (e.button === 1 || (e.button === 0 && e.shiftKey && tool === "select" && !handle)) {
      setDrag({ mode: "pan", sx: e.clientX, sy: e.clientY, view });
      return;
    }
    if (!canEdit) {
      setSel(hitTest(raw, tol));
      setDrag({ mode: "pan", sx: e.clientX, sy: e.clientY, view });
      return;
    }

    if (handle && editingPoints) {
      const [kind, idx] = handle.split(":");
      const i = Number(idx);
      if (kind === "v") setDrag({ mode: "vertex", base: doc, index: i, outline: sel?.kind === "outline" });
      else if (kind === "m") {
        const pts = [...editingPoints];
        pts.splice(i + 1, 0, p);
        const next = setSelPoints(doc, pts);
        setDoc(next);
        setDrag({ mode: "vertex", base: doc, index: i + 1, outline: sel?.kind === "outline" });
      } else if (kind === "r") {
        const c = centroid(editingPoints);
        setDrag({ mode: "rotate", base: doc, center: c, a0: Math.atan2(raw[1] - c[1], raw[0] - c[0]), points: editingPoints });
      } else if (kind === "b") setDrag({ mode: "resize", base: doc, handle: i, box: bbox(editingPoints), points: editingPoints });
      return;
    }

    switch (tool) {
      case "rect":
        setDrag({ mode: "rect", start: p, now: p });
        return;
      case "measure":
        setDrag({ mode: "measure", start: raw, now: raw });
        return;
      case "poly": {
        if (polyDraft.length >= 3 && dist(p, polyDraft[0]) <= tol * 1.5) return finishPoly();
        setPolyDraft((d) => [...d, p]);
        return;
      }
      case "marker": {
        const id = newId("m");
        const size = markerSize(markerKind, u);
        commit(mapFloor(doc, floor.id, (f) => ({ ...f, markers: [...f.markers, { id, kind: markerKind, x: p[0], y: p[1], size, rotation: 0, text: markerKind === "text" ? t("markers.text") : undefined }] })));
        setSel({ kind: "marker", id });
        return;
      }
      case "door": {
        if (selectedZone) {
          const door = closestOnPolygon(raw, selectedZone.points);
          commit(updateZone(doc, floor.id, selectedZone.id, (z) => ({ ...z, door: [round(door[0]), round(door[1])] })));
        }
        setTool("select");
        return;
      }
      case "path": {
        const hit = floor.paths.nodes.find((n) => dist(raw, [n.x, n.y]) <= tol * 1.3);
        if (hit) {
          if (lastNode && lastNode !== hit.id) commit(addEdge(doc, floor.id, lastNode, hit.id));
          setLastNode(hit.id);
          setSel({ kind: "node", id: hit.id });
          return;
        }
        const res = addNode(doc, floor.id, p, lastNode);
        commit(res.doc);
        setLastNode(res.id);
        setSel({ kind: "node", id: res.id });
        return;
      }
      default: {
        const hit = hitTest(raw, tol);
        setSel(hit);
        if (!hit) setDrag({ mode: "pan", sx: e.clientX, sy: e.clientY, view });
        else if (hit.kind === "node") setDrag({ mode: "node", base: doc, id: hit.id });
        else setDrag({ mode: "move", base: doc, start: p });
      }
    }
  };

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!floor) return;
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const k = pinch.current.d / Math.max(10, Math.hypot(a.x - b.x, a.y - b.y));
      const v = pinch.current.view;
      const w = Math.min(Math.max(v.w * k, floor.width * 0.05), floor.width * 4);
      const h = (w / v.w) * v.h;
      const [mx, my] = pinch.current.mid;
      setView({ x: mx - ((mx - v.x) * w) / v.w, y: my - ((my - v.y) * h) / v.h, w, h });
      return;
    }
    const raw = toFloor(e.clientX, e.clientY);
    const p = grid(raw, e.altKey);
    setHover(p);
    if (!drag) return;
    switch (drag.mode) {
      case "pan": {
        const k = unitsPerPx();
        setView({ ...drag.view, x: drag.view.x - (e.clientX - drag.sx) * k, y: drag.view.y - (e.clientY - drag.sy) * k });
        return;
      }
      case "move": {
        const dx = p[0] - drag.start[0];
        const dy = p[1] - drag.start[1];
        if (sel?.kind === "zone") setDoc(updateZone(drag.base, floor.id, sel.id, (z) => {
          const base = drag.base.floors.find((f) => f.id === floor.id)!.zones.find((x) => x.id === z.id)!;
          return { ...z, points: translate(base.points, dx, dy), door: base.door ? [base.door[0] + dx, base.door[1] + dy] : base.door };
        }));
        if (sel?.kind === "marker") setDoc(updateMarker(drag.base, floor.id, sel.id, (m) => {
          const base = drag.base.floors.find((f) => f.id === floor.id)!.markers.find((x) => x.id === m.id)!;
          return { ...m, x: base.x + dx, y: base.y + dy };
        }));
        return;
      }
      case "node":
        setDoc(moveNode(drag.base, floor.id, drag.id, p));
        return;
      case "vertex": {
        // Live points (a midpoint drag has already inserted its corner).
        if (!editingPoints) return;
        const live = [...editingPoints];
        live[drag.index] = p;
        setDoc(setSelPoints(doc, live));
        return;
      }
      case "resize": {
        const [hx, hy] = HANDLES[drag.handle];
        const b = drag.box;
        let x1 = b.x, y1 = b.y, x2 = b.x + b.w, y2 = b.y + b.h;
        if (hx === 0) x1 = p[0];
        if (hx === 1) x2 = p[0];
        if (hy === 0) y1 = p[1];
        if (hy === 1) y2 = p[1];
        const min = u * 0.5;
        const nb: Box = { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.max(min, Math.abs(x2 - x1)), h: Math.max(min, Math.abs(y2 - y1)) };
        setDoc(setSelPoints(drag.base, fitToBox(drag.points, b, nb)));
        return;
      }
      case "rotate": {
        const a = Math.atan2(raw[1] - drag.center[1], raw[0] - drag.center[0]);
        let deg = ((a - drag.a0) * 180) / Math.PI;
        if (!e.altKey) deg = snap(deg, e.shiftKey ? 15 : 5);
        setDoc(setSelPoints(drag.base, rotate(drag.points, deg, drag.center)));
        return;
      }
      case "rect":
        setDrag({ ...drag, now: p });
        return;
      case "measure":
        setDrag({ ...drag, now: raw });
        return;
    }
  };

  const onPointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (!drag || !floor) return;
    if (drag.mode === "rect") {
      const b = bbox([drag.start, drag.now]);
      if (b.w >= u && b.h >= u) {
        const id = newId("z");
        commit(mapFloor(doc, floor.id, (f) => ({ ...f, zones: [...f.zones, { id, type: zoneType, points: rect(b.x, b.y, b.w, b.h), storeId: null }] })));
        setSel({ kind: "zone", id });
        setTool("select");
      }
    } else if (drag.mode === "measure") {
      const len = dist(drag.start, drag.now);
      if (len > 1) setMeasured(len);
      setTool("select");
      setDrag(null);
      return;
    } else if ("base" in drag && drag.base !== doc) {
      commit(doc, drag.base);
    }
    setDrag(null);
  };

  const finishPoly = () => {
    if (!floor || polyDraft.length < 3) return;
    const id = newId("z");
    commit(mapFloor(doc, floor.id, (f) => ({ ...f, zones: [...f.zones, { id, type: zoneType, points: polyDraft, storeId: null }] })));
    setPolyDraft([]);
    setSel({ kind: "zone", id });
    setTool("select");
  };

  // Wheel zoom around the cursor (non-passive, so the page does not scroll).
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const m = svg.getScreenCTM();
      if (!m) return;
      const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
      setView((v) => {
        const k = Math.exp(e.deltaY * 0.0015);
        const w = Math.min(Math.max(v.w * k, 60), 40000);
        const h = (w / v.w) * v.h;
        return { x: pt.x - ((pt.x - v.x) * w) / v.w, y: pt.y - ((pt.y - v.y) * h) / v.h, w, h };
      });
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, []);

  const zoom = (k: number) => setView((v) => {
    const w = v.w * k;
    const h = v.h * k;
    return { x: v.x + (v.w - w) / 2, y: v.y + (v.h - h) / 2, w, h };
  });

  // ---------------------------------------------------------------- keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest("input, textarea, select, [contenteditable]")) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
        return;
      }
      if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void save(doc);
        return;
      }
      if (!floor || !canEdit) return;
      if (mod && e.key.toLowerCase() === "d" && sel) {
        e.preventDefault();
        const r = duplicate(doc, floor.id, sel);
        commit(r.doc);
        setSel(r.sel);
        return;
      }
      if (e.key === "Escape") {
        setPolyDraft([]);
        setLastNode(null);
        setTool("select");
        setSel(null);
        return;
      }
      if (e.key === "Enter" && tool === "poly") return finishPoly();
      if ((e.key === "Delete" || e.key === "Backspace") && sel) {
        e.preventDefault();
        commit(removeSelected(doc, floor.id, sel));
        setSel(null);
        return;
      }
      const step = e.shiftKey ? u : u / 10;
      const arrows: Record<string, Point> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      const d = arrows[e.key];
      if (d && sel?.kind === "zone") {
        e.preventDefault();
        commit(updateZone(doc, floor.id, sel.id, (z) => ({ ...z, points: translate(z.points, d[0], d[1]), door: z.door ? [z.door[0] + d[0], z.door[1] + d[1]] : z.door })));
      } else if (d && sel?.kind === "marker") {
        e.preventDefault();
        commit(updateMarker(doc, floor.id, sel.id, (m) => ({ ...m, x: m.x + d[0], y: m.y + d[1] })));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ---------------------------------------------------------------- publish
  const [publishing, setPublishing] = useState(false);
  const [note, setNote] = useState("");
  const [publishError, setPublishError] = useState<string | null>(null);
  const doPublish = async () => {
    setPublishError(null);
    if (doc !== savedDoc.current) await save(doc);
    if (doc !== savedDoc.current) return setPublishError(t("errors.saveFirst"));
    const res = await publishDraftAction(props.draftId, revRef.current, note);
    if (res.ok) {
      setPublishing(false);
      router.refresh();
    } else setPublishError(t(`errors.${res.error}`));
  };

  // ---------------------------------------------------------------- render
  if (!floor) {
    return (
      <EmptyMap
        canEdit={canEdit}
        onAdd={() => {
          const r = addFloor(doc);
          commit(r.doc);
          setFloorId(r.id);
          const f = r.doc.floors.find((x) => x.id === r.id);
          if (f) setView(fitView(f));
        }}
      />
    );
  }

  const k = unitsPerPx();
  const hs = 7 * k;
  const errors = issues.filter((i) => i.level === "error").length;
  const floorIssues = issues.filter((i) => !i.floorId || i.floorId === floor.id);
  const issueText = (i: Issue) => {
    const z = i.zoneIds?.map((id) => {
      const zone = doc.floors.flatMap((f) => f.zones).find((x) => x.id === id);
      const s = zone?.storeId ? storeMap.get(zone.storeId) : undefined;
      return s ? `${pickText(s.name, locale)}${s.unit ? ` · ${s.unit}` : ""}` : zone ? t(`types.${zone.type}`) : id;
    }).join(" ↔ ");
    return t(`issues.${i.code}`, { what: z ?? "", detail: i.detail ?? "" });
  };
  const cursor = drag?.mode === "pan" ? "grabbing" : tool === "select" ? "default" : "crosshair";

  return (
    <div className="flex h-[calc(100dvh-4rem)] min-h-[620px] flex-col gap-3 px-4 py-4 lg:h-dvh lg:px-6">
      {/* Title + actions */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-auto min-w-0">
          <h1 className="text-[22px] font-bold">{t("title")}</h1>
          <p className="text-sm text-ink-2">{t("subtitle")}</p>
        </div>
        <span className="rounded-full bg-saffron-soft px-3 py-1 text-xs font-bold whitespace-nowrap text-saffron-ink">{t("draft", { n: props.number })}</span>
        {props.publishedNumber && <span className="rounded-full bg-mint/15 px-3 py-1 text-xs font-bold whitespace-nowrap">{t("live", { n: props.publishedNumber })}</span>}
        <SaveBadge state={dirty && saveState === "saved" ? "dirty" : saveState} revision={revision} />
        {canEdit && (
          <button type="button" className="btn btn-sm" onClick={() => void save(doc)} disabled={!dirty || saveState === "saving"}>
            {t("save")}
          </button>
        )}
        <a className="btn btn-sm" href={`/${locale}/map/versions`}>{t("versions")}</a>
        {canPublish && (
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setPublishing(true)}>
            {t("publish")}
          </button>
        )}
      </div>

      {/* Floors + view controls */}
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label={t("floors")} className="flex flex-wrap gap-1.5">
          {floors.map((f) => (
            <button
              key={f.id}
              role="tab"
              aria-selected={f.id === floor.id}
              type="button"
              onClick={() => selectFloor(f.id)}
              className={`rounded-full border px-3.5 py-1.5 text-sm font-bold whitespace-nowrap ${f.id === floor.id ? "border-primary bg-primary text-on-primary" : "border-line-strong bg-surface"}`}
            >
              {pickText(f.name, locale)}
            </button>
          ))}
          {canEdit && (
            <button type="button" className="rounded-full border border-dashed border-line-strong px-3.5 py-1.5 text-sm font-bold" onClick={() => {
              const r = addFloor(doc);
              commit(r.doc);
              selectFloor(r.id);
              setFloorId(r.id);
            }}>
              ＋ {t("addFloor")}
            </button>
          )}
        </div>
        <span className="flex-1" />
        <button type="button" className="btn btn-sm" onClick={undo} disabled={!past.length} title={t("undo")} aria-label={t("undo")}>↶</button>
        <button type="button" className="btn btn-sm" onClick={redo} disabled={!future.length} title={t("redo")} aria-label={t("redo")}>↷</button>
        <span className="text-xs text-ink-3 tabular-nums">1 m = {round(u, 1)}</span>
        <button type="button" className="btn btn-sm" onClick={() => zoom(1 / 1.25)} aria-label={t("zoomIn")}>＋</button>
        <button type="button" className="btn btn-sm" onClick={() => zoom(1.25)} aria-label={t("zoomOut")}>－</button>
        <button type="button" className="btn btn-sm" onClick={() => setView(fitView(floor))}>{t("fit")}</button>
      </div>

      <div className="flex min-h-0 flex-1 gap-3 max-lg:flex-col">
        {/* Canvas */}
        <div className="relative min-h-[360px] flex-1 overflow-hidden rounded-[18px] border border-line" style={{ background: "radial-gradient(1200px 600px at 30% 0%, #fbf6ec, #efe7d9 70%)" }}>
          <svg
            ref={svgRef}
            className="size-full touch-none select-none"
            viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
            preserveAspectRatio="xMidYMid meet"
            style={{ cursor }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onDoubleClick={() => tool === "poly" && finishPoly()}
            aria-label={t("canvas")}
            role="img"
          >
            <FloorArt
              floor={floor}
              stores={storeMap}
              locale={locale}
              uid="ed"
              editor
              selectedId={sel?.kind === "zone" ? sel.id : null}
              highlight={new Set(issues.filter((i) => i.floorId === floor.id && i.level === "error").flatMap((i) => i.zoneIds ?? []))}
            >
              {/* corridor nodes */}
              {floor.paths.nodes.map((n) => (
                <circle key={n.id} cx={n.x} cy={n.y} r={hs * 0.5} fill={n.id === lastNode || (sel?.kind === "node" && sel.id === n.id) ? "#c8901c" : "#fff"} stroke="#8d8676" strokeWidth={hs * 0.25} opacity={tool === "path" || sel?.kind === "node" ? 1 : 0.7} />
              ))}
              {/* doors */}
              {floor.zones.filter((z) => z.door).map((z) => (
                <rect key={`d-${z.id}`} x={z.door![0] - hs * 0.7} y={z.door![1] - hs * 0.7} width={hs * 1.4} height={hs * 1.4} rx={hs * 0.3} fill="#2f6fde" opacity={sel?.kind === "zone" && sel.id === z.id ? 1 : 0.45} />
              ))}
              {/* selection handles */}
              {editingPoints && canEdit && <Handles points={editingPoints} hs={hs} outline={sel?.kind === "outline"} />}
              {selectedMarker && (
                <circle cx={selectedMarker.x} cy={selectedMarker.y} r={selectedMarker.size / 2 + hs} fill="none" stroke="#1b2433" strokeWidth={hs * 0.3} strokeDasharray={`${hs} ${hs * 0.7}`} />
              )}
              {selectedNode && <circle cx={selectedNode.x} cy={selectedNode.y} r={hs * 1.6} fill="none" stroke="#1b2433" strokeWidth={hs * 0.3} />}
              {/* drafts */}
              {drag?.mode === "rect" && (() => {
                const b = bbox([drag.start, drag.now]);
                return <rect x={b.x} y={b.y} width={b.w} height={b.h} fill="rgba(200,144,28,.15)" stroke="#c8901c" strokeWidth={hs * 0.35} strokeDasharray={`${hs} ${hs * 0.6}`} />;
              })()}
              {drag?.mode === "measure" && (
                <g>
                  <line x1={drag.start[0]} y1={drag.start[1]} x2={drag.now[0]} y2={drag.now[1]} stroke="#2f6fde" strokeWidth={hs * 0.4} />
                  <text x={drag.now[0] + hs} y={drag.now[1] - hs} fontSize={hs * 2} fill="#2f6fde" fontWeight={700}>{round(dist(drag.start, drag.now) / u, 1)} m</text>
                </g>
              )}
              {tool === "poly" && polyDraft.length > 0 && (
                <g>
                  <polyline points={[...polyDraft, hover ?? polyDraft.at(-1)!].map((q) => q.join(",")).join(" ")} fill="rgba(200,144,28,.12)" stroke="#c8901c" strokeWidth={hs * 0.35} />
                  {polyDraft.map((q, i) => <circle key={i} cx={q[0]} cy={q[1]} r={hs * 0.7} fill={i === 0 ? "#c8901c" : "#fff"} stroke="#c8901c" strokeWidth={hs * 0.3} />)}
                </g>
              )}
              {tool === "path" && lastNode && hover && (() => {
                const n = floor.paths.nodes.find((x) => x.id === lastNode);
                return n ? <line x1={n.x} y1={n.y} x2={hover[0]} y2={hover[1]} stroke="#c8901c" strokeWidth={hs * 0.3} strokeDasharray={`${hs * 0.3} ${hs}`} /> : null;
              })()}
            </FloorArt>
          </svg>

          {/* Tool rail */}
          {canEdit && (
            <div className="absolute top-3 left-3 flex flex-col gap-1.5">
              {([["select", "↖"], ["rect", "▭"], ["poly", "⬠"], ["path", "⋯"], ["measure", "📏"]] as const).map(([key, icon]) => (
                <button key={key} type="button" title={t(`tools.${key}`)} aria-label={t(`tools.${key}`)} aria-pressed={tool === key} onClick={() => { setTool(key); setPolyDraft([]); }}
                  className={`grid size-10 place-items-center rounded-[11px] border text-base shadow-sm ${tool === key ? "border-[#b98418] bg-gradient-to-b from-[#e0a93a] to-[#c8901c] text-[#1b1200]" : "border-line bg-surface"}`}>
                  {icon}
                </button>
              ))}
              <button type="button" title={t("outline")} aria-pressed={sel?.kind === "outline"} onClick={() => { setSel({ kind: "outline" }); setTool("select"); }}
                className={`grid size-10 place-items-center rounded-[11px] border text-[11px] font-bold shadow-sm ${sel?.kind === "outline" ? "border-primary bg-primary text-on-primary" : "border-line bg-surface"}`}>
                ⬚
              </button>
            </div>
          )}

          {/* Hint */}
          <p className="pointer-events-none absolute top-3 right-3 max-w-[300px] rounded-[10px] bg-ink/85 px-3 py-2 text-xs text-surface">
            {t(`hints.${tool === "select" ? (sel ? sel.kind : "select") : tool === "marker" ? "marker_tool" : tool}`)}
          </p>

          {/* Creation palette (like the reference: shops, services, icons) */}
          {canEdit && (
            <div className="absolute inset-x-3 bottom-3 flex gap-1.5 overflow-x-auto rounded-[14px] bg-surface/70 p-1.5 shadow-sm backdrop-blur [scrollbar-width:thin]">
              {ZONE_TOOLS.map((z) => (
                <button key={z} type="button" onClick={() => { setZoneType(z); setTool(tool === "poly" ? "poly" : "rect"); }}
                  className={`flex items-center gap-1.5 rounded-[10px] border px-2.5 py-1.5 text-xs font-bold whitespace-nowrap shadow-sm ${(tool === "rect" || tool === "poly") && zoneType === z ? "border-[#b98418] bg-gradient-to-b from-[#e0a93a] to-[#c8901c] text-[#1b1200]" : "border-line bg-surface/95"}`}>
                  <GlyphIcon name={z} className="size-4" /> {t(`types.${z}`)}
                </button>
              ))}
              <span className="mx-1 w-px self-stretch bg-line-strong" />
              {MARKER_TOOLS.map((m) => (
                <button key={m} type="button" onClick={() => { setMarkerKind(m); setTool("marker"); }}
                  className={`flex items-center gap-1.5 rounded-[10px] border px-2.5 py-1.5 text-xs font-bold whitespace-nowrap shadow-sm ${tool === "marker" && markerKind === m ? "border-[#b98418] bg-gradient-to-b from-[#e0a93a] to-[#c8901c] text-[#1b1200]" : "border-line bg-surface/95"}`}>
                  <GlyphIcon name={m === "plant" ? "empty" : m} className="size-4" /> {t(`markers.${m}`)}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Inspector */}
        <aside className="flex w-full shrink-0 flex-col gap-3 overflow-y-auto rounded-[18px] border border-line bg-surface p-4 lg:w-[330px]">
          {measured !== null && (
            <MeasureBox units={measured} onApply={(m) => { commit(calibrate(doc, floor.id, measured, m)); setMeasured(null); }} onCancel={() => setMeasured(null)} />
          )}
          {selectedZone ? (
            <ZonePanel
              key={selectedZone.id}
              zone={selectedZone}
              floor={floor}
              doc={doc}
              stores={stores}
              locale={locale}
              canEdit={canEdit}
              onChange={(fn) => commit(updateZone(doc, floor.id, selectedZone.id, fn))}
              onDoor={() => setTool("door")}
              onDuplicate={() => { const r = duplicate(doc, floor.id, sel); commit(r.doc); setSel(r.sel); }}
              onDelete={() => { commit(removeSelected(doc, floor.id, sel)); setSel(null); }}
            />
          ) : selectedMarker ? (
            <MarkerPanel
              key={selectedMarker.id}
              marker={selectedMarker}
              u={u}
              stores={stores}
              locale={locale}
              canEdit={canEdit}
              onChange={(fn) => commit(updateMarker(doc, floor.id, selectedMarker.id, fn))}
              onDelete={() => { commit(removeSelected(doc, floor.id, sel)); setSel(null); }}
            />
          ) : selectedNode ? (
            <div className="grid gap-2">
              <h2 className="text-xs font-extrabold tracking-wider text-ink-3 uppercase">{t("inspector.node")}</h2>
              <p className="text-sm text-ink-2">{t("inspector.nodeHint")}</p>
              {canEdit && <button type="button" className="btn btn-sm text-danger" onClick={() => { commit(removeSelected(doc, floor.id, sel)); setSel(null); setLastNode(null); }}>{t("inspector.delete")}</button>}
            </div>
          ) : (
            <FloorPanel
              key={floor.id}
              floor={floor}
              canEdit={canEdit}
              isFirst={floors[0]?.id === floor.id}
              isLast={floors.at(-1)?.id === floor.id}
              onChange={(fn) => commit(mapFloor(doc, floor.id, fn))}
              onMeasure={() => setTool("measure")}
              onShift={(d) => commit(shiftFloor(doc, floor.id, d))}
              onDelete={() => {
                if (!window.confirm(t("inspector.deleteFloorConfirm"))) return;
                const next = removeFloor(doc, floor.id);
                commit(next);
                const rest = sortedFloors(next);
                if (rest[0]) selectFloor(rest[0].id);
                else setFloorId(null);
              }}
            />
          )}

          <div className="mt-1 grid gap-1.5">
            <h2 className="flex items-center justify-between text-xs font-extrabold tracking-wider text-ink-3 uppercase">
              {t("issues.title")}
              <span className={`rounded-full px-2 py-0.5 text-[11px] ${errors ? "bg-danger-soft text-danger" : issues.length ? "bg-saffron-soft text-saffron-ink" : "bg-mint/15"}`}>
                {issues.length}
              </span>
            </h2>
            {floorIssues.length === 0 ? (
              <p className="rounded-[9px] bg-mint/10 px-3 py-2 text-sm">✓ {t("issues.none")}</p>
            ) : (
              floorIssues.slice(0, 30).map((i, n) => (
                <button key={n} type="button" onClick={() => i.zoneIds?.[0] && setSel({ kind: "zone", id: i.zoneIds[0] })}
                  className={`rounded-[9px] px-3 py-2 text-left text-[13px] ${i.level === "error" ? "bg-danger-soft text-danger" : "bg-saffron-soft text-ink"}`}>
                  {i.level === "error" ? "⛔" : "⚠"} {issueText(i)}
                </button>
              ))
            )}
            {issues.length > floorIssues.length && <p className="text-xs text-ink-3">{t("issues.otherFloors", { n: issues.length - floorIssues.length })}</p>}
          </div>
        </aside>
      </div>

      {publishing && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-ink/45 p-4" role="dialog" aria-modal="true" aria-labelledby="pub-title">
          <div className="grid w-full max-w-[560px] gap-4 rounded-[18px] bg-surface p-6 shadow-2xl">
            <h2 id="pub-title" className="text-xl font-bold">{t("publishDialog.title", { n: props.number })}</h2>
            <p className="text-sm text-ink-2">{t("publishDialog.body")}</p>
            {hasErrors(issues) ? (
              <p className="rounded-[10px] bg-danger-soft px-3 py-2 text-sm font-semibold text-danger">{t("publishDialog.blocked", { n: errors })}</p>
            ) : issues.length > 0 ? (
              <label className="grid gap-1.5 text-sm font-semibold">
                {t("publishDialog.note", { n: issues.length })}
                <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={500} placeholder={t("publishDialog.notePlaceholder")} className="rounded-lg border border-line-strong bg-surface px-3 py-2 font-normal" />
              </label>
            ) : (
              <p className="rounded-[10px] bg-mint/10 px-3 py-2 text-sm">✓ {t("issues.none")}</p>
            )}
            {publishError && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm font-semibold text-danger">{publishError}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn" onClick={() => setPublishing(false)}>{t("publishDialog.cancel")}</button>
              <button type="button" className="btn btn-primary" disabled={hasErrors(issues) || (issues.length > 0 && !note.trim())} onClick={() => void doPublish()}>
                {t("publishDialog.confirm")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Handles({ points, hs, outline }: { points: Point[]; hs: number; outline: boolean }) {
  const b = bbox(points);
  const c = centroid(points);
  return (
    <g>
      {!outline && <rect x={b.x} y={b.y} width={b.w} height={b.h} fill="none" stroke="#1b2433" strokeWidth={hs * 0.22} strokeDasharray={`${hs * 0.8} ${hs * 0.6}`} pointerEvents="none" />}
      {/* midpoints: drag to add a corner */}
      {points.map((p, i) => {
        const q = points[(i + 1) % points.length];
        return <circle key={`m${i}`} data-h={`m:${i}`} cx={(p[0] + q[0]) / 2} cy={(p[1] + q[1]) / 2} r={hs * 0.55} fill="#fff" stroke="#c8901c" strokeWidth={hs * 0.25} style={{ cursor: "copy" }} />;
      })}
      {/* corners: drag to reshape */}
      {points.map((p, i) => (
        <circle key={`v${i}`} data-h={`v:${i}`} cx={p[0]} cy={p[1]} r={hs * 0.75} fill="#c8901c" stroke="#fff" strokeWidth={hs * 0.25} style={{ cursor: "move" }} />
      ))}
      {!outline && HANDLES.map(([hx, hy], i) => (
        <rect key={`b${i}`} data-h={`b:${i}`} x={b.x + hx * b.w - hs * 0.7} y={b.y + hy * b.h - hs * 0.7} width={hs * 1.4} height={hs * 1.4} rx={hs * 0.2} fill="#fff" stroke="#1b2433" strokeWidth={hs * 0.3}
          style={{ cursor: ["nwse-resize", "ns-resize", "nesw-resize", "ew-resize", "nwse-resize", "ns-resize", "nesw-resize", "ew-resize"][i] }} />
      ))}
      {!outline && (
        <g data-h="r:0" style={{ cursor: "grab" }}>
          <line x1={c[0]} y1={b.y} x2={c[0]} y2={b.y - hs * 3.2} stroke="#1b2433" strokeWidth={hs * 0.22} />
          <circle cx={c[0]} cy={b.y - hs * 3.8} r={hs * 0.95} fill="#fff" stroke="#1b2433" strokeWidth={hs * 0.3} />
          <path d={`M${c[0] - hs * 0.45} ${b.y - hs * 3.7} a ${hs * 0.45} ${hs * 0.45} 0 1 1 ${hs * 0.45} ${hs * 0.45}`} fill="none" stroke="#1b2433" strokeWidth={hs * 0.2} />
        </g>
      )}
    </g>
  );
}

function SaveBadge({ state, revision }: { state: "saved" | "dirty" | "saving" | "stale" | "failed"; revision: number }) {
  const t = useTranslations("map");
  const tone = { saved: "text-ink-3", dirty: "text-saffron-ink", saving: "text-ink-3", stale: "text-danger", failed: "text-danger" }[state];
  return <span className={`text-xs font-semibold whitespace-nowrap ${tone}`} aria-live="polite">{t(`saveState.${state}`, { rev: revision })}</span>;
}

function EmptyMap({ canEdit, onAdd }: { canEdit: boolean; onAdd: () => void }) {
  const t = useTranslations("map");
  return (
    <section className="mx-auto grid max-w-xl gap-4 px-6 py-16 text-center">
      <h1 className="text-2xl font-bold">{t("title")}</h1>
      <p className="text-ink-2">{t("emptyMap")}</p>
      {canEdit && <button type="button" className="btn btn-primary mx-auto" onClick={onAdd}>＋ {t("addFloor")}</button>}
    </section>
  );
}

function MeasureBox({ units, onApply, onCancel }: { units: number; onApply: (meters: number) => void; onCancel: () => void }) {
  const t = useTranslations("map");
  const [m, setM] = useState("");
  return (
    <form className="grid gap-2 rounded-[12px] bg-sky/10 p-3" onSubmit={(e) => { e.preventDefault(); const v = Number(m.replace(",", ".")); if (v > 0) onApply(v); }}>
      <label className="grid gap-1 text-sm font-semibold">
        {t("inspector.measureAsk")}
        <input autoFocus inputMode="decimal" value={m} onChange={(e) => setM(e.target.value)} className="rounded-lg border border-line-strong bg-surface px-3 py-1.5" placeholder="12.5" />
      </label>
      <p className="text-xs text-ink-3">{t("inspector.measureHint", { units: Math.round(units) })}</p>
      <div className="flex gap-2"><button className="btn btn-primary btn-sm" type="submit">{t("inspector.apply")}</button><button className="btn btn-sm" type="button" onClick={onCancel}>{t("publishDialog.cancel")}</button></div>
    </form>
  );
}

const field = "w-full rounded-lg border border-line-strong bg-surface px-2.5 py-1.5 text-sm";
const H2 = ({ children }: { children: ReactNode }) => <h2 className="text-xs font-extrabold tracking-wider text-ink-3 uppercase">{children}</h2>;

function ZonePanel({ zone, floor, doc, stores, locale, canEdit, onChange, onDoor, onDuplicate, onDelete }: {
  zone: Floor["zones"][number]; floor: Floor; doc: MapDoc; stores: EditorStore[]; locale: TextLocale; canEdit: boolean;
  onChange: (fn: (z: Floor["zones"][number]) => Floor["zones"][number]) => void; onDoor: () => void; onDuplicate: () => void; onDelete: () => void;
}) {
  const t = useTranslations("map");
  const [q, setQ] = useState("");
  const b = bbox(zone.points);
  const u = floor.unitsPerMeter;
  const linked = useMemo(() => new Set(doc.floors.flatMap((f) => f.zones).filter((z) => z.storeId && z.id !== zone.id).map((z) => z.storeId!)), [doc, zone.id]);
  const store = zone.storeId ? stores.find((s) => s.id === zone.storeId) : undefined;
  const key = searchKey(q);
  const found = stores.filter((s) => !key || searchKey(`${pickText(s.name, "uz")} ${pickText(s.name, "ru")} ${s.unit ?? ""}`).includes(key)).slice(0, 8);
  const keys = [...new Set(doc.floors.flatMap((f) => f.zones).filter((z) => z.type === zone.type && z.connector).map((z) => z.connector!))];

  return (
    <div className="grid gap-3">
      <H2>{t("inspector.zone")}</H2>
      <div className="flex flex-wrap gap-1.5">
        {ZONE_TOOLS.map((ty) => (
          <button key={ty} type="button" disabled={!canEdit} onClick={() => onChange((z) => ({ ...z, type: ty, storeId: ty === "store" ? z.storeId : null, connector: isConnector(ty) ? z.connector ?? null : null }))}
            className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${zone.type === ty ? "border-saffron bg-saffron-soft text-saffron-ink" : "border-line-strong"}`}>
            {t(`types.${ty}`)}
          </button>
        ))}
      </div>

      {zone.type === "store" && (
        <div className="grid gap-1.5">
          <span className="text-xs font-bold text-ink-3">{t("inspector.store")}</span>
          {store ? (
            <div className="flex items-center gap-2 rounded-[10px] border border-line p-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- small logo from our own /media */}
              {store.logoUrl ? <img src={store.logoUrl} alt="" className="size-9 rounded-lg object-cover" /> : <span className="grid size-9 place-items-center rounded-lg bg-primary text-xs font-bold text-on-primary">{pickText(store.name, locale).slice(0, 2).toUpperCase()}</span>}
              <span className="min-w-0 flex-1"><b className="block truncate text-sm">{pickText(store.name, locale)}</b><span className="text-xs text-ink-3">{store.unit}</span></span>
              {canEdit && <button type="button" className="text-xs font-bold text-danger" onClick={() => onChange((z) => ({ ...z, storeId: null }))}>✕</button>}
            </div>
          ) : (
            <p className="rounded-[9px] bg-danger-soft px-3 py-1.5 text-xs font-semibold text-danger">{t("inspector.noStore")}</p>
          )}
          {canEdit && (
            <>
              <input className={field} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("inspector.storeSearch")} />
              <ul className="grid max-h-48 gap-0.5 overflow-y-auto">
                {found.map((s) => (
                  <li key={s.id}>
                    <button type="button" onClick={() => onChange((z) => ({ ...z, storeId: s.id }))} className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-ink/5 ${s.id === zone.storeId ? "bg-saffron-soft" : ""}`}>
                      <span className="min-w-0 flex-1 truncate">{pickText(s.name, locale)}</span>
                      <span className="text-xs text-ink-3">{s.unit}</span>
                      {linked.has(s.id) && <span className="text-[10px] font-bold text-saffron-ink" title={t("inspector.onMapAlready")}>●</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}

      {zone.type !== "store" && (
        <label className="grid gap-1 text-xs font-bold text-ink-3">
          {t("inspector.label")}
          <input className={field} disabled={!canEdit} value={zone.label?.uz ?? ""} maxLength={60} onChange={(e) => onChange((z) => ({ ...z, label: { ...z.label, uz: e.target.value } }))} placeholder="uz" />
          <input className={field} disabled={!canEdit} value={zone.label?.cy ?? ""} maxLength={60} onChange={(e) => onChange((z) => ({ ...z, label: { ...z.label, cy: e.target.value } }))} placeholder="ўз" />
          <input className={field} disabled={!canEdit} value={zone.label?.ru ?? ""} maxLength={60} onChange={(e) => onChange((z) => ({ ...z, label: { ...z.label, ru: e.target.value } }))} placeholder="ru" />
        </label>
      )}

      {isConnector(zone.type) && (
        <label className="grid gap-1 text-xs font-bold text-ink-3">
          {t("inspector.connector")}
          <input className={field} disabled={!canEdit} list={`conn-${zone.type}`} value={zone.connector ?? ""} maxLength={32}
            onChange={(e) => onChange((z) => ({ ...z, connector: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-").slice(0, 32) || null }))} placeholder="sharq" />
          <datalist id={`conn-${zone.type}`}>{keys.map((k) => <option key={k} value={k} />)}</datalist>
          <span className="font-normal">{t("inspector.connectorHint")}</span>
        </label>
      )}

      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-[10px] bg-ink/[0.04] p-3 text-sm">
        <dt className="text-ink-3">{t("inspector.size")}</dt><dd className="tabular-nums">{round(b.w / u, 1)} × {round(b.h / u, 1)} m</dd>
        <dt className="text-ink-3">{t("inspector.area")}</dt><dd className="tabular-nums">{round(area(zone.points) / (u * u), 1)} m²</dd>
        <dt className="text-ink-3">{t("inspector.corners")}</dt><dd>{zone.points.length}</dd>
      </dl>

      {canEdit && (
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className="btn btn-sm" onClick={() => onChange((z) => ({ ...z, points: rotate(z.points, -15) }))}>⟲ 15°</button>
          <button type="button" className="btn btn-sm" onClick={() => onChange((z) => ({ ...z, points: rotate(z.points, 15) }))}>⟳ 15°</button>
          <button type="button" className="btn btn-sm" onClick={() => onChange((z) => ({ ...z, points: rotate(z.points, 90) }))}>⟳ 90°</button>
          <button type="button" className="btn btn-sm" onClick={onDoor}>🚪 {t("inspector.setDoor")}</button>
          <button type="button" className="btn btn-sm" onClick={onDuplicate}>⧉ {t("inspector.duplicate")}</button>
          <button type="button" className="btn btn-sm text-danger" onClick={onDelete}>{t("inspector.delete")}</button>
        </div>
      )}
    </div>
  );
}

function MarkerPanel({ marker, u, stores, locale, canEdit, onChange, onDelete }: {
  marker: Floor["markers"][number]; u: number; stores: EditorStore[]; locale: TextLocale; canEdit: boolean;
  onChange: (fn: (m: Floor["markers"][number]) => Floor["markers"][number]) => void; onDelete: () => void;
}) {
  const t = useTranslations("map");
  return (
    <div className="grid gap-3">
      <H2>{t("inspector.marker")}</H2>
      <div className="flex flex-wrap gap-1.5">
        {MARKER_KINDS.map((k) => (
          <button key={k} type="button" disabled={!canEdit} onClick={() => onChange((m) => ({ ...m, kind: k }))}
            className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${marker.kind === k ? "border-saffron bg-saffron-soft text-saffron-ink" : "border-line-strong"}`}>
            {t(`markers.${k}`)}
          </button>
        ))}
      </div>
      <label className="grid gap-1 text-xs font-bold text-ink-3">
        {t("inspector.sizeM", { m: round(marker.size / u, 1) })}
        <input type="range" min={0.8 * u} max={12 * u} step={u / 10} disabled={!canEdit} value={marker.size} onChange={(e) => onChange((m) => ({ ...m, size: Number(e.target.value) }))} />
      </label>
      <label className="grid gap-1 text-xs font-bold text-ink-3">
        {t("inspector.rotation", { deg: Math.round(marker.rotation) })}
        <input type="range" min={-180} max={180} step={5} disabled={!canEdit} value={marker.rotation} onChange={(e) => onChange((m) => ({ ...m, rotation: Number(e.target.value) }))} />
      </label>
      {marker.kind !== "plant" && (
        <label className="grid gap-1 text-xs font-bold text-ink-3">
          {t("inspector.text")}
          <input className={field} disabled={!canEdit} value={marker.text ?? ""} maxLength={40} onChange={(e) => onChange((m) => ({ ...m, text: e.target.value || undefined }))} />
        </label>
      )}
      {marker.kind === "logo" && (
        <label className="grid gap-1 text-xs font-bold text-ink-3">
          {t("inspector.store")}
          <select className={field} disabled={!canEdit} value={marker.storeId ?? ""} onChange={(e) => onChange((m) => ({ ...m, storeId: e.target.value || null }))}>
            <option value="">—</option>
            {stores.map((s) => <option key={s.id} value={s.id}>{pickText(s.name, locale)} {s.unit ?? ""}</option>)}
          </select>
        </label>
      )}
      {canEdit && <button type="button" className="btn btn-sm text-danger" onClick={onDelete}>{t("inspector.delete")}</button>}
    </div>
  );
}

function FloorPanel({ floor, canEdit, isFirst, isLast, onChange, onMeasure, onShift, onDelete }: {
  floor: Floor; canEdit: boolean; isFirst: boolean; isLast: boolean;
  onChange: (fn: (f: Floor) => Floor) => void; onMeasure: () => void; onShift: (d: 1 | -1) => void; onDelete: () => void;
}) {
  const t = useTranslations("map");
  return (
    <div className="grid gap-3">
      <H2>{t("inspector.floor")}</H2>
      <label className="grid gap-1 text-xs font-bold text-ink-3">
        {t("inspector.floorName")}
        {(["uz", "cy", "ru"] as const).map((l) => (
          <input key={l} className={field} disabled={!canEdit} value={floor.name[l] ?? ""} maxLength={60} placeholder={l} onChange={(e) => onChange((f) => ({ ...f, name: { ...f.name, [l]: e.target.value } }))} />
        ))}
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="grid gap-1 text-xs font-bold text-ink-3">
          {t("inspector.level")}
          <input type="number" className={field} disabled={!canEdit} value={floor.level} min={-10} max={200} onChange={(e) => onChange((f) => ({ ...f, level: Math.trunc(Number(e.target.value)) || 0 }))} />
        </label>
        <label className="grid gap-1 text-xs font-bold text-ink-3">
          {t("inspector.north")}
          <input type="number" className={field} disabled={!canEdit} value={floor.northDeg} min={0} max={359} step={15} onChange={(e) => onChange((f) => ({ ...f, northDeg: ((Number(e.target.value) % 360) + 360) % 360 }))} />
        </label>
      </div>
      <div className="rounded-[10px] bg-ink/[0.04] p-3 text-sm">
        <p>{t("inspector.scaleValue", { n: round(floor.unitsPerMeter, 2) })}</p>
        <p className="text-xs text-ink-3">{t("inspector.floorSize", { w: round(floor.width / floor.unitsPerMeter, 0), h: round(floor.height / floor.unitsPerMeter, 0) })}</p>
        {canEdit && <button type="button" className="btn btn-sm mt-2" onClick={onMeasure}>📏 {t("inspector.measure")}</button>}
      </div>
      {canEdit && (
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className="btn btn-sm" disabled={isLast} onClick={() => onShift(1)}>↑ {t("inspector.floorUp")}</button>
          <button type="button" className="btn btn-sm" disabled={isFirst} onClick={() => onShift(-1)}>↓ {t("inspector.floorDown")}</button>
          <button type="button" className="btn btn-sm text-danger" onClick={onDelete}>{t("inspector.deleteFloor")}</button>
        </div>
      )}
      <p className="text-xs text-ink-3">{t("inspector.floorHint")}</p>
    </div>
  );
}

/** Shown when there is no draft: opening one copies the published map. */
export function OpenDraftButton({ label, fromId, href }: { label: string; fromId?: string; href: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button type="button" className="btn btn-primary" disabled={busy} onClick={async () => {
      setBusy(true);
      const res = await openDraftAction(fromId);
      setBusy(false);
      if (res.ok) router.push(href);
      router.refresh();
    }}>
      {label}
    </button>
  );
}
