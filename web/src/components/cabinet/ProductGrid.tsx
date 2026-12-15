"use client";
// Product photo grid with manual ordering (PRD F39). Built for a mouse, a touch
// monoblock at the till and a phone alike:
//   - grab the ⠿ handle (finger, mouse or pen) and move the card; others make room;
//   - or use the ← → buttons (keyboard, screen readers);
//   - tap the photo to open it full screen; tap the name to edit.
// Every change is saved at once; the site shows products in the same order.

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { Quality } from "@/lib/images";
import { imageUrl, pickWidth, srcSet } from "@/lib/images";
import { formatUzs } from "@/lib/products";
import { reorderProductsAction } from "@/server/product-actions";
import { Lightbox, type LightboxPhoto } from "@/components/media/Lightbox";

export type GridItem = {
  id: string;
  name: string;
  priceUzs: number;
  salePriceUzs: number | null;
  status: "draft" | "pending" | "published" | "hidden";
  statusLabel: string;
  inStock: boolean;
  quality: Quality | null;
  photos: LightboxPhoto[];
};

type SaveState = "idle" | "saving" | "saved" | "failed";

function move<T>(list: T[], from: number, to: number): T[] {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/** Scrolls the page while a card is held near the top or bottom edge. */
function edgeScroll(y: number) {
  const zone = 80;
  if (y < zone) window.scrollBy(0, -Math.ceil((zone - y) / 4));
  else if (y > innerHeight - zone) window.scrollBy(0, Math.ceil((y - (innerHeight - zone)) / 4));
}

export function ProductGrid({ items, canReorder, editHref }: { items: GridItem[]; canReorder: boolean; editHref: string }) {
  const t = useTranslations("products");
  const [order, setOrder] = useState(() => items.map((i) => i.id));
  const [dragging, setDragging] = useState<string | null>(null);
  const [save, setSave] = useState<SaveState>("idle");
  const [viewer, setViewer] = useState<{ id: string; start: number } | null>(null);
  const [, startTransition] = useTransition();
  const startOrder = useRef<string[]>([]);
  // The drag handlers read the latest order without waiting for a re-render.
  const orderRef = useRef(order);
  useEffect(() => {
    orderRef.current = order;
  }, [order]);
  const byId = new Map(items.map((i) => [i.id, i]));

  // New data from the server (after a save, a new product, a search) wins.
  const serverKey = items.map((i) => i.id).join(",");
  const [seenKey, setSeenKey] = useState(serverKey);
  if (seenKey !== serverKey) {
    setSeenKey(serverKey);
    setOrder(items.map((i) => i.id));
  }

  useEffect(() => {
    if (save !== "saved") return;
    const timer = setTimeout(() => setSave("idle"), 2500);
    return () => clearTimeout(timer);
  }, [save]);

  function persist(next: string[]) {
    setSave("saving");
    startTransition(async () => {
      const result = await reorderProductsAction(next);
      setSave(result.ok ? "saved" : "failed");
      if (!result.ok) setOrder(items.map((i) => i.id));
    });
  }

  function moveBy(id: string, delta: number) {
    const from = order.indexOf(id);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= order.length) return;
    const next = move(order, from, to);
    setOrder(next);
    persist(next);
    // Keep keyboard focus on the same button after the card moves.
    requestAnimationFrame(() => document.getElementById(`mv-${delta < 0 ? "l" : "r"}-${id}`)?.focus());
  }

  // ---- pointer drag (mouse, touch, pen: one code path) ----
  function onHandleDown(e: React.PointerEvent<HTMLButtonElement>, id: string) {
    if (!canReorder || (e.pointerType === "mouse" && e.button !== 0)) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    startOrder.current = orderRef.current;
    setDragging(id);
  }
  function onHandleMove(e: React.PointerEvent<HTMLButtonElement>) {
    if (!dragging) return;
    edgeScroll(e.clientY);
    // The card under the finger, skipping the held card itself.
    const over = document
      .elementsFromPoint(e.clientX, e.clientY)
      .map((el) => el.closest<HTMLElement>("[data-pid]")?.dataset.pid)
      .find((pid) => pid && pid !== dragging);
    if (!over) return;
    const list = orderRef.current;
    const next = move(list, list.indexOf(dragging), list.indexOf(over));
    orderRef.current = next;
    setOrder(next);
  }
  function onHandleUp() {
    if (!dragging) return;
    setDragging(null);
    if (orderRef.current.join() !== startOrder.current.join()) persist(orderRef.current);
  }

  const open = viewer && byId.get(viewer.id);

  return (
    <>
      <div className="mt-3 flex min-h-6 flex-wrap items-center gap-3 text-sm">
        {canReorder && <span className="text-ink-3">{t("orderHint")}</span>}
        <span role="status" aria-live="polite" className="font-semibold">
          {save === "saving" && <span className="text-ink-3">{t("orderSaving")}</span>}
          {save === "saved" && <span className="text-success">✓ {t("orderSaved")}</span>}
          {save === "failed" && <span className="text-danger">{t("orderFailed")}</span>}
        </span>
      </div>
      <ul className={`mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 lg:gap-4 xl:grid-cols-5 ${dragging ? "select-none" : ""}`}>
        {order.map((id, index) => {
          const p = byId.get(id);
          if (!p) return null;
          const isDragging = dragging === id;
          const cover = p.photos[0];
          const off = p.salePriceUzs ? Math.round((1 - p.salePriceUzs / p.priceUzs) * 100) : 0;
          return (
            <li
              key={id}
              data-pid={id}
              className={`group relative flex flex-col overflow-hidden rounded-xl border bg-surface transition-[box-shadow,transform] duration-150 ${
                isDragging ? "z-10 scale-[1.03] border-lapis shadow-xl ring-2 ring-lapis/40" : "border-line hover:shadow-md"
              }`}
            >
              <button
                type="button"
                onClick={() => cover && setViewer({ id, start: 0 })}
                disabled={!cover}
                aria-label={cover ? `${t("viewPhoto")}: ${p.name}` : t("noPhoto")}
                className="relative block aspect-[4/5] w-full cursor-zoom-in overflow-hidden bg-[#EEEDEA] disabled:cursor-default"
              >
                {cover ? (
                  // eslint-disable-next-line @next/next/no-img-element -- our own WebP sizes, see lib/images.ts
                  <img
                    src={imageUrl(cover.id, pickWidth(cover.widths, 480))}
                    srcSet={srcSet(cover.id, cover.widths)}
                    sizes="(min-width: 1280px) 18vw, (min-width: 1024px) 22vw, (min-width: 640px) 30vw, 48vw"
                    alt=""
                    draggable={false}
                    loading={index < 10 ? "eager" : "lazy"}
                    decoding="async"
                    className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                ) : (
                  <span className="grid size-full place-items-center text-sm text-ink-3">{t("noPhoto")}</span>
                )}
                {p.photos.length > 1 && (
                  <span className="absolute bottom-2 left-2 rounded-md bg-black/55 px-1.5 py-0.5 text-xs font-semibold text-white tabular-nums">
                    {t("photoCount", { n: p.photos.length })}
                  </span>
                )}
                {p.quality && (
                  <span
                    className={`absolute top-2 right-2 rounded-md px-1.5 py-0.5 text-xs font-bold ${
                      p.quality === "low" ? "bg-warning-soft text-warning" : "bg-surface/90 text-success"
                    }`}
                  >
                    {t(`quality.${p.quality}`)}
                  </span>
                )}
                {off > 0 && <span className="absolute bottom-2 right-2 rounded-md bg-danger px-1.5 py-0.5 text-xs font-bold text-white">−{off}%</span>}
              </button>

              {canReorder && (
                <button
                  type="button"
                  onPointerDown={(e) => onHandleDown(e, id)}
                  onPointerMove={onHandleMove}
                  onPointerUp={onHandleUp}
                  onPointerCancel={onHandleUp}
                  aria-label={t("dragHandle", { n: index + 1 })}
                  className="absolute top-1.5 left-1.5 flex h-9 min-w-11 cursor-grab touch-none items-center justify-center gap-1 rounded-lg bg-surface/95 px-2 text-sm font-bold text-ink-2 shadow-sm active:cursor-grabbing"
                >
                  <span aria-hidden="true">⠿</span>
                  <span className="tabular-nums">{index + 1}</span>
                </button>
              )}

              <Link href={`${editHref}${id}`} scroll={false} className="flex flex-1 flex-col gap-1 px-3 pt-2.5 pb-3 focus-visible:outline-none">
                <b className="line-clamp-2 min-h-10 text-sm leading-5 font-semibold group-hover:text-lapis">{p.name}</b>
                <span className="text-[15px] tabular-nums">
                  <b className="font-bold">{formatUzs(p.salePriceUzs ?? p.priceUzs)}</b> <span className="text-xs text-ink-3">so&apos;m</span>
                  {p.salePriceUzs && <s className="ml-1.5 text-xs text-ink-3">{formatUzs(p.priceUzs)}</s>}
                </span>
                <span className="mt-auto flex flex-wrap items-center gap-1.5 pt-1 text-xs">
                  <span
                    className={`rounded px-1.5 py-0.5 font-semibold ${
                      p.status === "published"
                        ? "bg-success-soft text-success"
                        : p.status === "pending"
                          ? "bg-lapis-soft text-lapis"
                          : p.status === "hidden"
                            ? "bg-warning-soft text-warning"
                            : "bg-subtle text-ink-2"
                    }`}
                  >
                    {p.statusLabel}
                  </span>
                  {!p.inStock && <span className="rounded bg-danger-soft px-1.5 py-0.5 font-semibold text-danger">{t("outOfStock")}</span>}
                  <span className="ml-auto font-semibold text-lapis opacity-0 transition-opacity group-hover:opacity-100 max-lg:hidden">{t("edit")} →</span>
                </span>
              </Link>

              {canReorder && (
                <div className="pointer-events-none absolute inset-x-0 top-0 flex aspect-[4/5] items-end justify-center gap-2 p-2 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 max-lg:hidden">
                  <button
                    id={`mv-l-${id}`}
                    type="button"
                    onClick={() => moveBy(id, -1)}
                    disabled={index === 0}
                    aria-label={`${t("moveEarlier")}: ${p.name}`}
                    className="pointer-events-auto grid size-10 place-items-center rounded-lg bg-surface/95 text-ink shadow-sm hover:text-lapis disabled:opacity-40"
                  >
                    ←
                  </button>
                  <button
                    id={`mv-r-${id}`}
                    type="button"
                    onClick={() => moveBy(id, 1)}
                    disabled={index === order.length - 1}
                    aria-label={`${t("moveLater")}: ${p.name}`}
                    className="pointer-events-auto grid size-10 place-items-center rounded-lg bg-surface/95 text-ink shadow-sm hover:text-lapis disabled:opacity-40"
                  >
                    →
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {open && (
        <Lightbox
          photos={open.photos}
          start={viewer.start}
          title={open.name}
          onClose={() => setViewer(null)}
          labels={{
            close: t("close"),
            prev: t("photoPrev"),
            next: t("photoNext"),
            zoomIn: t("zoomIn"),
            zoomOut: t("zoomOut"),
            counter: (n, total) => t("photoOf", { n, total }),
          }}
        />
      )}
    </>
  );
}
