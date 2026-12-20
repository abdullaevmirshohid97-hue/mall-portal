"use client";
// Pan, wheel zoom and two-finger pinch for a map <svg> (Stage 3C, F4).
// The view is the svg viewBox in floor units. A pointer that goes down and up
// without moving more than TAP_PX is reported as a tap at a floor point
// (through a ref, so the caller can keep its handler fresh in an effect).
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import type { Floor } from "@/lib/map/doc";
import type { Box, Point } from "@/lib/map/geometry";

export type View = Box;
const TAP_PX = 6;
const MIN_W = 60;

export function fitView(f: Pick<Floor, "width" | "height">, pad = 0.04): View {
  const p = Math.max(f.width, f.height) * pad;
  return { x: -p, y: -p, w: f.width + 2 * p, h: f.height + 2 * p };
}

/** A view of `box` with margin, never closer than `minW` units across. */
export function focusView(box: Box, aspect: number, minW: number): View {
  const w = Math.max(box.w * 3, box.h * 3 * aspect, minW);
  const h = w / aspect;
  return { x: box.x + box.w / 2 - w / 2, y: box.y + box.h / 2 - h / 2, w, h };
}

export function useViewport(svgRef: RefObject<SVGSVGElement | null>, initial: View, onTap: RefObject<(p: Point) => void>) {
  const [view, setView] = useState<View>(initial);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pan = useRef<{ sx: number; sy: number; view: View; moved: boolean } | null>(null);
  const pinch = useRef<{ d: number; view: View; mid: Point } | null>(null);
  const maxW = useRef(initial.w * 2);

  const toFloor = useCallback(
    (clientX: number, clientY: number): Point => {
      const m = svgRef.current?.getScreenCTM();
      if (!m) return [0, 0];
      const p = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
      return [p.x, p.y];
    },
    [svgRef],
  );

  const clampW = (w: number) => Math.min(Math.max(w, MIN_W), maxW.current);

  const reset = useCallback((v: View) => {
    maxW.current = Math.max(maxW.current, v.w * 2);
    setView(v);
  }, []);

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), view, mid: toFloor((a.x + b.x) / 2, (a.y + b.y) / 2) };
      pan.current = null;
      return;
    }
    pan.current = { sx: e.clientX, sy: e.clientY, view, moved: false };
  };

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const k = pinch.current.d / Math.max(10, Math.hypot(a.x - b.x, a.y - b.y));
      const v = pinch.current.view;
      const w = clampW(v.w * k);
      const h = (w / v.w) * v.h;
      const [mx, my] = pinch.current.mid;
      setView({ x: mx - ((mx - v.x) * w) / v.w, y: my - ((my - v.y) * h) / v.h, w, h });
      return;
    }
    const p = pan.current;
    if (!p) return;
    const dx = e.clientX - p.sx;
    const dy = e.clientY - p.sy;
    if (!p.moved && Math.hypot(dx, dy) < TAP_PX) return;
    p.moved = true;
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    // viewBox meets the box: one CSS pixel is the larger of the two ratios.
    const k = Math.max(p.view.w / rect.width, p.view.h / rect.height);
    setView({ ...p.view, x: p.view.x - dx * k, y: p.view.y - dy * k });
  };

  const onPointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    const wasPinch = pinch.current !== null;
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    const p = pan.current;
    if (pointers.current.size === 0) pan.current = null;
    if (!wasPinch && p && !p.moved && e.type === "pointerup") onTap.current(toFloor(e.clientX, e.clientY));
  };

  // Wheel zoom around the cursor; non-passive so the page does not scroll.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const m = svg.getScreenCTM();
      if (!m) return;
      const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
      setView((v) => {
        const w = clampW(v.w * Math.exp(e.deltaY * 0.0015));
        const h = (w / v.w) * v.h;
        return { x: pt.x - ((pt.x - v.x) * w) / v.w, y: pt.y - ((pt.y - v.y) * h) / v.h, w, h };
      });
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, [svgRef]);

  const zoom = (k: number) =>
    setView((v) => {
      const w = clampW(v.w * k);
      const h = (w / v.w) * v.h;
      return { x: v.x + (v.w - w) / 2, y: v.y + (v.h - h) / 2, w, h };
    });

  return { view, setView: reset, zoom, handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp } };
}
