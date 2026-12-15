"use client";
// A row of photo thumbnails; a tap opens the full-screen viewer at that photo.
// Used by the admin review queue and the public store page.
import { useState } from "react";
import { useTranslations } from "next-intl";
import { imageUrl, pickWidth } from "@/lib/images";
import { Lightbox, type LightboxPhoto } from "./Lightbox";

export function PhotoStrip({
  photos,
  title,
  size = 96,
  ratio = 4 / 5,
  className = "",
}: {
  photos: LightboxPhoto[];
  title: string;
  /** Thumbnail height in CSS px (width follows `ratio`). */
  size?: number;
  /** Width / height of a thumbnail: 4:5 for products, 4:3 for store interiors. */
  ratio?: number;
  className?: string;
}) {
  const t = useTranslations("products");
  const [start, setStart] = useState<number | null>(null);
  if (photos.length === 0) return null;
  const w = Math.round(size * ratio);
  return (
    <>
      <ul className={`flex gap-2 overflow-x-auto ${className}`}>
        {photos.map((p, i) => (
          <li key={p.id} className="shrink-0">
            <button
              type="button"
              onClick={() => setStart(i)}
              aria-label={t("viewPhoto")}
              className="block overflow-hidden rounded-lg bg-[#EEEDEA] outline-offset-2"
              style={{ width: w, height: size }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- our own /media WebP copies, sized by the server */}
              <img src={imageUrl(p.id, pickWidth(p.widths, w * 2))} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
            </button>
          </li>
        ))}
      </ul>
      {start !== null && (
        <Lightbox
          photos={photos}
          start={start}
          title={title}
          onClose={() => setStart(null)}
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
