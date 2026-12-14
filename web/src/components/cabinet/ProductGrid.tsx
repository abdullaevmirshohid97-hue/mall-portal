"use client";
// Product photo grid with manual ordering (PRD F39). Mouse: drag a card onto
// another one. Keyboard and touch: the ← → buttons on each card. Every change is
// saved at once; the site shows products in the same order.

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { Quality } from "@/lib/images";
import { imageUrl, pickWidth, srcSet } from "@/lib/images";
import { formatUzs } from "@/lib/products";
import { reorderProductsAction } from "@/server/product-actions";

export type GridItem = {
  id: string;
  name: string;
  priceUzs: number;
  salePriceUzs: number | null;
  status: "draft" | "published" | "hidden";
  statusLabel: string;
  inStock: boolean;
  cover: { id: string; widths: number[]; quality: Quality } | null;
};

type SaveState = "idle" | "saving" | "saved" | "failed";

function move<T>(list: T[], from: number, to: number): T[] {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export function ProductGrid({
  items,
  canReorder,
  editHref,
}: {
  items: GridItem[];
  canReorder: boolean;
  /** Link prefix; the product id is appended. */
  editHref: string;
}) {
  const t = useTranslations("products");
  const [order, setOrder] = useState(() => items.map((i) => i.id));
  const [dragging, setDragging] = useState<string | null>(null);
  const [save, setSave] = useState<SaveState>("idle");
  const [, startTransition] = useTransition();
  const startOrder = useRef<string[]>([]);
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

  return (
    <>
      <div className="mt-4 flex min-h-6 flex-wrap items-center gap-3 text-sm">
        {canReorder && <span className="text-ink-3">⠿ {t("orderHint")}</span>}
        <span role="status" aria-live="polite" className="font-semibold">
          {save === "saving" && <span className="text-ink-3">{t("orderSaving")}</span>}
          {save === "saved" && <span className="text-success">✓ {t("orderSaved")}</span>}
          {save === "failed" && <span className="text-danger">{t("orderFailed")}</span>}
        </span>
      </div>
      <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 lg:gap-4 2xl:grid-cols-5">
        {order.map((id, index) => {
          const p = byId.get(id);
          if (!p) return null;
          const isDragging = dragging === id;
          return (
            <li
              key={id}
              draggable={canReorder}
              onDragStart={(e) => {
                startOrder.current = order;
                setDragging(id);
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", id);
              }}
              onDragOver={(e) => {
                if (!dragging || dragging === id) return;
                e.preventDefault();
                const from = order.indexOf(dragging);
                if (from !== index) setOrder(move(order, from, index));
              }}
              onDrop={(e) => e.preventDefault()}
              onDragEnd={() => {
                setDragging(null);
                if (order.join() !== startOrder.current.join()) persist(order);
              }}
              className={`group relative overflow-hidden rounded-xl border bg-surface transition-shadow ${
                isDragging ? "border-lapis opacity-60 shadow-lg" : "border-line hover:shadow-md"
              } ${canReorder ? "cursor-grab active:cursor-grabbing" : ""}`}
            >
              <Link href={`${editHref}${id}`} draggable={false} className="block focus-visible:outline-none">
                <div className="relative aspect-[4/5] bg-subtle">
                  {p.cover ? (
                    // eslint-disable-next-line @next/next/no-img-element -- our own WebP sizes, see lib/images.ts
                    <img
                      src={imageUrl(p.cover.id, pickWidth(p.cover.widths, 480))}
                      srcSet={srcSet(p.cover.id, p.cover.widths)}
                      sizes="(min-width: 1536px) 18vw, (min-width: 1024px) 22vw, (min-width: 640px) 30vw, 48vw"
                      alt=""
                      draggable={false}
                      loading={index < 8 ? "eager" : "lazy"}
                      decoding="async"
                      className="size-full object-cover"
                    />
                  ) : (
                    <span className="grid size-full place-items-center text-sm text-ink-3">{t("noPhoto")}</span>
                  )}
                  {p.cover && (
                    <span
                      className={`absolute top-2 right-2 rounded-md px-1.5 py-0.5 text-xs font-bold ${
                        p.cover.quality === "low" ? "bg-warning-soft text-warning" : "bg-surface/90 text-success"
                      }`}
                    >
                      {t(`quality.${p.cover.quality}`)}
                    </span>
                  )}
                </div>
                <div className="grid gap-1 px-3 py-2.5">
                  <b className="line-clamp-1 text-sm font-semibold group-hover:text-lapis">{p.name}</b>
                  <span className="text-sm tabular-nums">
                    {p.salePriceUzs ? (
                      <>
                        <b className="font-semibold">{formatUzs(p.salePriceUzs)}</b>{" "}
                        <s className="text-ink-3">{formatUzs(p.priceUzs)}</s>
                      </>
                    ) : (
                      <b className="font-semibold">{formatUzs(p.priceUzs)}</b>
                    )}{" "}
                    <span className="text-ink-3">so&apos;m</span>
                  </span>
                  <span className="flex flex-wrap gap-1.5 text-xs">
                    <span
                      className={`rounded px-1.5 py-0.5 font-semibold ${
                        p.status === "published" ? "bg-success-soft text-success" : p.status === "hidden" ? "bg-warning-soft text-warning" : "bg-subtle text-ink-2"
                      }`}
                    >
                      {p.statusLabel}
                    </span>
                    {!p.inStock && <span className="rounded bg-danger-soft px-1.5 py-0.5 font-semibold text-danger">{t("outOfStock")}</span>}
                  </span>
                </div>
              </Link>
              <span
                className="pointer-events-none absolute top-2 left-2 rounded-md bg-surface/90 px-1.5 py-0.5 text-xs font-bold text-ink-2 tabular-nums"
                aria-hidden="true"
              >
                {canReorder ? "⠿ " : ""}
                {index + 1}
              </span>
              {canReorder && (
                // Same box as the photo (4:5), so the buttons sit on its bottom edge.
                <div className="pointer-events-none absolute inset-x-0 top-0 flex aspect-[4/5] items-end justify-end gap-1 p-2 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 max-lg:opacity-100">
                  <button
                    id={`mv-l-${id}`}
                    type="button"
                    onClick={() => moveBy(id, -1)}
                    disabled={index === 0}
                    aria-label={`${t("moveEarlier")}: ${p.name}`}
                    className="pointer-events-auto grid size-9 place-items-center rounded-md bg-surface/95 text-ink shadow-sm hover:text-lapis disabled:opacity-40"
                  >
                    ←
                  </button>
                  <button
                    id={`mv-r-${id}`}
                    type="button"
                    onClick={() => moveBy(id, 1)}
                    disabled={index === order.length - 1}
                    aria-label={`${t("moveLater")}: ${p.name}`}
                    className="pointer-events-auto grid size-9 place-items-center rounded-md bg-surface/95 text-ink shadow-sm hover:text-lapis disabled:opacity-40"
                  >
                    →
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
