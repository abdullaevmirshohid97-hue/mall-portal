"use client";
// A product on the public store page: the cover photo opens the full-screen
// viewer (swipe, zoom) with all photos; price with the old one crossed out;
// "Savatga" with the size/colour choice when the store takes orders.
import { useState } from "react";
import { useTranslations } from "next-intl";
import { imageUrl, pickWidth, srcSet } from "@/lib/images";
import { formatUzs } from "@/lib/products";
import { Lightbox, type LightboxPhoto } from "@/components/media/Lightbox";
import { AddToCart } from "@/components/shop/AddToCart";
import type { PublicVariant } from "@/lib/cart";

export function ProductTile({
  name,
  description,
  priceUzs,
  salePriceUzs,
  inStock,
  photos,
  order,
}: {
  name: string;
  description: string;
  priceUzs: number;
  salePriceUzs: number | null;
  inStock: boolean;
  photos: LightboxPhoto[];
  /** Set when the store takes orders (Stage 10): the "Savatga" button. */
  order?: { store: string; variants: PublicVariant[] };
}) {
  const t = useTranslations("site.directory");
  const p = useTranslations("products");
  const [open, setOpen] = useState(false);
  const cover = photos[0];
  const onSale = salePriceUzs !== null && salePriceUzs < priceUzs;

  return (
    <li className="glass flex flex-col overflow-hidden rounded-[22px]">
      <button
        type="button"
        onClick={() => cover && setOpen(true)}
        disabled={!cover}
        aria-label={cover ? `${p("viewPhoto")}: ${name}` : name}
        className="relative block aspect-[4/5] w-full overflow-hidden bg-[#EEEDEA] outline-offset-[-3px]"
      >
        {cover && (
          // eslint-disable-next-line @next/next/no-img-element -- our own /media WebP copies with srcset
          <img
            src={imageUrl(cover.id, pickWidth(cover.widths, 480))}
            srcSet={srcSet(cover.id, cover.widths)}
            sizes="(min-width: 1280px) 280px, (min-width: 640px) 33vw, 50vw"
            alt=""
            loading="lazy"
            decoding="async"
            className={`size-full object-cover transition duration-300 hover:scale-[1.03] ${inStock ? "" : "opacity-60 grayscale"}`}
          />
        )}
        <span className="absolute top-2.5 left-2.5 flex gap-1.5">
          {onSale && <span className="rounded-full bg-orange px-2.5 py-1 text-xs font-black text-on-primary">{t("sale")}</span>}
          {!inStock && <span className="rounded-full bg-ink/75 px-2.5 py-1 text-xs font-bold text-white">{t("outOfStock")}</span>}
        </span>
        {photos.length > 1 && (
          <span className="absolute right-2.5 bottom-2.5 rounded-full bg-ink/70 px-2 py-0.5 text-[11px] font-semibold text-white">
            {t("photos", { n: photos.length })}
          </span>
        )}
      </button>
      <div className="flex flex-1 flex-col gap-1 px-4 pt-3 pb-4">
        <h3 className="line-clamp-2 leading-snug font-bold">{name}</h3>
        {description && <p className="line-clamp-2 text-sm text-ink-3">{description}</p>}
        <p className="mt-auto pt-2 tabular-nums">
          {onSale ? (
            <>
              <b className="text-lg text-coral-ink">{formatUzs(salePriceUzs!)}</b> <span className="text-sm">{t("sum")}</span>{" "}
              <s className="text-sm text-ink-3">{formatUzs(priceUzs)}</s>
            </>
          ) : (
            <>
              <b className="text-lg">{formatUzs(priceUzs)}</b> <span className="text-sm">{t("sum")}</span>
            </>
          )}
        </p>
        {order && order.variants.length > 0 && <AddToCart store={order.store} variants={order.variants} />}
      </div>
      {open && (
        <Lightbox
          photos={photos}
          start={0}
          title={name}
          onClose={() => setOpen(false)}
          labels={{
            close: p("close"),
            prev: p("photoPrev"),
            next: p("photoNext"),
            zoomIn: p("zoomIn"),
            zoomOut: p("zoomOut"),
            counter: (n, total) => p("photoOf", { n, total }),
          }}
        />
      )}
    </li>
  );
}
