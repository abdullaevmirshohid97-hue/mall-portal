"use client";
// Full-screen photo viewer (PRD F38): cabinet now, public product page and kiosk
// later. Built for touch monoblocks and kiosks as much as for a mouse:
//   swipe or ← → to change photo, pinch / double-tap / wheel to zoom, drag to pan,
//   Esc or ✕ to close.
// Speed: gestures write the CSS transform straight to the element (no React
// render per finger move), the already-loaded small copy is shown at once and the
// sharp copy swaps in when it is decoded, and the neighbours are preloaded.

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { imageUrl, pickWidth, srcSet } from "@/lib/images";

export type LightboxPhoto = { id: string; widths: number[]; width: number; height: number };

type Labels = { close: string; prev: string; next: string; zoomIn: string; zoomOut: string; counter: (n: number, total: number) => string };

const MAX_ZOOM = 5;

/** Starts loading and decoding a photo in the background so showing it later is instant. */
function preload(photo: LightboxPhoto | undefined, cssWidth: number) {
  if (!photo || typeof window === "undefined") return;
  const img = new Image();
  img.src = imageUrl(photo.id, pickWidth(photo.widths, cssWidth * window.devicePixelRatio));
  void img.decode().catch(() => undefined);
}

export function Lightbox({
  photos,
  start,
  title,
  labels,
  onClose,
}: {
  photos: LightboxPhoto[];
  start: number;
  title: string;
  labels: Labels;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(start);
  const stage = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const view = useRef({ scale: 1, x: 0, y: 0 });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ startX: number; startY: number; dist: number; scale: number; x: number; y: number; moved: boolean; t: number } | null>(null);
  const lastTap = useRef(0);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const photo = photos[index];

  const apply = useCallback((animate = false) => {
    const el = layer.current;
    if (!el) return;
    const { scale, x, y } = view.current;
    el.style.transition = animate ? "transform 180ms ease-out" : "none";
    el.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${scale})`;
  }, []);

  const reset = useCallback(() => {
    view.current = { scale: 1, x: 0, y: 0 };
    apply(true);
  }, [apply]);

  const go = useCallback(
    (delta: number) => setIndex((i) => Math.min(photos.length - 1, Math.max(0, i + delta))),
    [photos.length],
  );

  const zoomAt = useCallback(
    (factor: number, cx: number, cy: number) => {
      const rect = stage.current?.getBoundingClientRect();
      if (!rect) return;
      const v = view.current;
      const scale = Math.min(MAX_ZOOM, Math.max(1, v.scale * factor));
      // Keep the point under the finger / cursor in place while zooming.
      const px = cx - rect.left - rect.width / 2;
      const py = cy - rect.top - rect.height / 2;
      const k = scale / v.scale;
      view.current = scale === 1 ? { scale: 1, x: 0, y: 0 } : { scale, x: px - (px - v.x) * k, y: py - (py - v.y) * k };
      apply(true);
    },
    [apply],
  );

  // Keyboard, focus and page scroll lock.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    closeBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
      else if (e.key === "+" || e.key === "=") zoomAt(1.5, innerWidth / 2, innerHeight / 2);
      else if (e.key === "-") zoomAt(1 / 1.5, innerWidth / 2, innerHeight / 2);
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    document.addEventListener("keydown", onKey, true);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, [go, onClose, zoomAt]);

  // New photo: reset the view and warm up its neighbours.
  useEffect(() => {
    view.current = { scale: 1, x: 0, y: 0 };
    apply(false);
    const w = stage.current?.clientWidth ?? 1200;
    preload(photos[index + 1], w);
    preload(photos[index - 1], w);
  }, [index, photos, apply]);

  // Wheel zoom needs a non-passive listener to stop the page from scrolling.
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomAt(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX, e.clientY);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  function onPointerDown(e: React.PointerEvent) {
    stage.current?.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pts = [...pointers.current.values()];
    const v = view.current;
    gesture.current = {
      startX: pts[0].x,
      startY: pts[0].y,
      dist: pts.length === 2 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0,
      scale: v.scale,
      x: v.x,
      y: v.y,
      moved: false,
      t: performance.now(),
    };
  }

  function onPointerMove(e: React.PointerEvent) {
    if (!pointers.current.has(e.pointerId) || !gesture.current) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    const pts = [...pointers.current.values()];
    if (pts.length === 2 && g.dist > 0) {
      // Pinch: scale by the change in finger distance, around their midpoint.
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const scale = Math.min(MAX_ZOOM, Math.max(1, g.scale * (dist / g.dist)));
      view.current = { scale, x: g.x, y: g.y };
      g.moved = true;
      apply(false);
      return;
    }
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    if (Math.abs(dx) + Math.abs(dy) > 6) g.moved = true;
    if (view.current.scale > 1) view.current = { ...view.current, x: g.x + dx, y: g.y + dy };
    else view.current = { scale: 1, x: dx, y: 0 }; // follow the finger while swiping
    apply(false);
  }

  function onPointerUp(e: React.PointerEvent) {
    const g = gesture.current;
    pointers.current.delete(e.pointerId);
    if (!g || pointers.current.size > 0) return;
    gesture.current = null;
    const dx = e.clientX - g.startX;
    if (view.current.scale === 1 && g.moved) {
      const fast = Math.abs(dx) / Math.max(1, performance.now() - g.t) > 0.4;
      if ((dx < -60 || (fast && dx < -20)) && index < photos.length - 1) return go(1);
      if ((dx > 60 || (fast && dx > 20)) && index > 0) return go(-1);
      return reset();
    }
    if (!g.moved) {
      const now = performance.now();
      if (now - lastTap.current < 300) {
        // Double tap / double click: zoom to 2.5× there, or back to fit.
        if (view.current.scale > 1) reset();
        else zoomAt(2.5, e.clientX, e.clientY);
        lastTap.current = 0;
      } else lastTap.current = now;
    }
  }

  if (!photo) return null;
  const small = pickWidth(photo.widths, 480);

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-50 flex flex-col bg-[#0B0F17] text-white select-none">
      <div className="flex items-center gap-3 px-4 py-3">
        <span className="line-clamp-1 text-sm font-semibold">{title}</span>
        <span className="text-sm text-white/60 tabular-nums">{labels.counter(index + 1, photos.length)}</span>
        <span className="ml-auto flex gap-2">
          <button type="button" onClick={() => zoomAt(1 / 1.5, innerWidth / 2, innerHeight / 2)} aria-label={labels.zoomOut} className="grid size-11 place-items-center rounded-lg bg-white/10 text-xl hover:bg-white/20">
            −
          </button>
          <button type="button" onClick={() => zoomAt(1.5, innerWidth / 2, innerHeight / 2)} aria-label={labels.zoomIn} className="grid size-11 place-items-center rounded-lg bg-white/10 text-xl hover:bg-white/20">
            +
          </button>
          <button ref={closeBtn} type="button" onClick={onClose} aria-label={labels.close} className="grid size-11 place-items-center rounded-lg bg-white/10 text-lg hover:bg-white/20">
            ✕
          </button>
        </span>
      </div>

      <div
        ref={stage}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className="relative mx-2 mb-2 min-h-0 flex-1 cursor-zoom-in touch-none overflow-hidden"
      >
        {/* Two layers in one moving box: the small copy is already cached from the
            grid, so something is on screen in the same frame as the tap; the sharp
            copy for this screen fades in over it once it is decoded. */}
        <div key={photo.id} ref={layer} className="absolute inset-0 will-change-transform">
          {/* eslint-disable-next-line @next/next/no-img-element -- our own WebP sizes, see lib/images.ts */}
          <img src={imageUrl(photo.id, small)} alt="" draggable={false} className="absolute inset-0 size-full object-contain" />
          {/* eslint-disable-next-line @next/next/no-img-element -- our own WebP sizes, see lib/images.ts */}
          <img
            src={imageUrl(photo.id, small)}
            srcSet={srcSet(photo.id, photo.widths)}
            sizes="100vw"
            alt=""
            draggable={false}
            decoding="async"
            fetchPriority="high"
            data-sharp=""
            onLoad={(e) => e.currentTarget.classList.remove("opacity-0")}
            className="absolute inset-0 size-full object-contain opacity-0 transition-opacity duration-150"
          />
        </div>
        {index > 0 && (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => go(-1)}
            aria-label={labels.prev}
            className="absolute top-1/2 left-3 grid size-14 -translate-y-1/2 place-items-center rounded-full bg-black/45 text-2xl hover:bg-black/65"
          >
            ←
          </button>
        )}
        {index < photos.length - 1 && (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => go(1)}
            aria-label={labels.next}
            className="absolute top-1/2 right-3 grid size-14 -translate-y-1/2 place-items-center rounded-full bg-black/45 text-2xl hover:bg-black/65"
          >
            →
          </button>
        )}
      </div>

      {photos.length > 1 && (
        <div className="flex justify-center gap-2 overflow-x-auto px-4 py-3">
          {photos.map((p, i) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={labels.counter(i + 1, photos.length)}
              aria-current={i === index ? "true" : undefined}
              className="size-16 shrink-0 overflow-hidden rounded-md opacity-60 ring-saffron aria-[current=true]:opacity-100 aria-[current=true]:ring-2"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- thumbnails */}
              <img src={imageUrl(p.id, pickWidth(p.widths, 160))} alt="" className="size-full object-cover" draggable={false} />
            </button>
          ))}
        </div>
      )}
    </div>,
    document.body,
  );
}
