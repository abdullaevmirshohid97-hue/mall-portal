import "server-only";
// Public map read (Stage 3C; PRD F4, F50, F51). Runs through withPublicDb, so
// RLS shows only the published map version and published stores/products.
// The document is cleaned before it leaves the server: a zone or logo marker
// that points at a store the public cannot see loses its storeId, so a hidden
// or draft store is drawn as an unnamed unit and leaks nothing.
import { cache } from "react";
import type { LocalizedText } from "@/lib/catalog";
import type { DirectoryCategory } from "@/lib/directory";
import { parseMapDoc, type MapDoc } from "@/lib/map/doc";
import { withPublicDb } from "./db";
import type { PublicPhoto } from "./public";

/** Products shown in the store panel on the map; the store page has the rest. */
export const PANEL_PRODUCTS = 6;

export type PanelProduct = { id: string; name: LocalizedText; priceUzs: number; salePriceUzs: number | null; photo: PublicPhoto | null };
export type PublicMapStore = {
  id: string;
  slug: string;
  name: LocalizedText;
  description: LocalizedText;
  unit: string | null;
  logoUrl: string | null;
  hours: { open: string; close: string } | null;
  categoryIds: string[];
  productCount: number;
  products: PanelProduct[];
  /** Published interior photos (F51), in the store's order. */
  photos: PublicPhoto[];
};
export type PublicMap = { number: number; doc: MapDoc; stores: PublicMapStore[]; categories: DirectoryCategory[] };

/** Store ids the document links to, zones and logo markers alike. */
function linkedStoreIds(doc: MapDoc): string[] {
  const ids = new Set<string>();
  for (const f of doc.floors) {
    for (const z of f.zones) if (z.storeId) ids.add(z.storeId);
    for (const m of f.markers) if (m.storeId) ids.add(m.storeId);
  }
  return [...ids];
}

/** Drops links to stores outside `visible`. Pure; exported for tests. */
export function publicDoc(doc: MapDoc, visible: Set<string>): MapDoc {
  return {
    ...doc,
    floors: doc.floors.map((f) => ({
      ...f,
      // A hidden store's label goes too: staff may have typed its name there.
      zones: f.zones.map((z) => (z.storeId && !visible.has(z.storeId) ? { ...z, storeId: undefined, label: undefined } : z)),
      markers: f.markers.map((m) => (m.storeId && !visible.has(m.storeId) ? { ...m, storeId: undefined } : m)),
    })),
  };
}

type ProductRow = { id: string; store_id: string; name: unknown; price_uzs: number; sale_price_uzs: number | null; total: bigint };

/** The published map with the public data of every store on it, or null before the first publish. */
export const getPublicMap = cache(async (): Promise<PublicMap | null> => {
  return withPublicDb(async (tx) => {
    const version = await tx.mapVersion.findFirst({ where: { status: "published" }, select: { number: true, doc: true } });
    if (!version) return null;
    const parsed = parseMapDoc(version.doc);
    if (!parsed.ok) return null;

    const ids = linkedStoreIds(parsed.doc);
    const rows = ids.length
      ? await tx.store.findMany({
          where: { id: { in: ids }, status: "published" },
          select: { id: true, slug: true, name: true, description: true, unit: true, logoUrl: true, openingHours: true },
        })
      : [];
    const storeIds = rows.map((s) => s.id);
    const links = storeIds.length
      ? await tx.storeCategory.findMany({ where: { storeId: { in: storeIds } }, select: { storeId: true, categoryId: true } })
      : [];
    const usedCats = [...new Set(links.map((l) => l.categoryId))];
    const cats = usedCats.length
      ? await tx.category.findMany({ where: { id: { in: usedCats } }, select: { id: true, slug: true, name: true }, orderBy: [{ sortOrder: "asc" }, { slug: "asc" }] })
      : [];

    // The first PANEL_PRODUCTS products of each store in one query (window
    // function); RLS still filters to published products of published stores.
    const products = storeIds.length
      ? await tx.$queryRaw<ProductRow[]>`
          SELECT id, store_id, name, price_uzs, sale_price_uzs, total FROM (
            SELECT p.id, p.store_id, p.name, p.price_uzs, p.sale_price_uzs,
                   row_number() OVER (PARTITION BY p.store_id ORDER BY p.position, p.created_at) AS n,
                   count(*) OVER (PARTITION BY p.store_id) AS total
            FROM products p
            WHERE p.status = 'published' AND p.store_id = ANY(${storeIds}::uuid[])
          ) ranked
          WHERE n <= ${PANEL_PRODUCTS}`
      : [];
    const covers = products.length
      ? await tx.productImage.findMany({
          where: { productId: { in: products.map((p) => p.id) } },
          select: { id: true, productId: true, widths: true, width: true, height: true },
          orderBy: [{ position: "asc" }, { createdAt: "asc" }],
        })
      : [];
    // Interior photos (F51): RLS shows only published photos of published stores;
    // the status filter says so here too.
    const interior = storeIds.length
      ? await tx.storePhoto.findMany({
          where: { storeId: { in: storeIds }, status: "published" },
          select: { id: true, storeId: true, widths: true, width: true, height: true },
          orderBy: [{ position: "asc" }, { createdAt: "asc" }],
        })
      : [];
    const photosOf = new Map<string, PublicPhoto[]>();
    for (const { storeId, ...photo } of interior) photosOf.set(storeId, [...(photosOf.get(storeId) ?? []), photo]);
    // First photo of each product is its cover.
    const cover = new Map<string, PublicPhoto>();
    for (const { productId, ...photo } of covers) if (!cover.has(productId)) cover.set(productId, photo);
    const byStore = new Map<string, ProductRow[]>();
    for (const p of products) byStore.set(p.store_id, [...(byStore.get(p.store_id) ?? []), p]);

    const stores = rows.map((s): PublicMapStore => {
      const h = s.openingHours as { daily?: { open?: string; close?: string } } | null;
      const own = byStore.get(s.id) ?? [];
      return {
        id: s.id,
        slug: s.slug,
        name: s.name as LocalizedText,
        description: (s.description ?? {}) as LocalizedText,
        unit: s.unit,
        logoUrl: s.logoUrl,
        hours: h?.daily?.open && h.daily.close ? { open: h.daily.open, close: h.daily.close } : null,
        categoryIds: links.filter((l) => l.storeId === s.id).map((l) => l.categoryId),
        productCount: own.length ? Number(own[0].total) : 0,
        products: own.map((p) => ({
          id: p.id,
          name: p.name as LocalizedText,
          priceUzs: p.price_uzs,
          salePriceUzs: p.sale_price_uzs,
          photo: cover.get(p.id) ?? null,
        })),
        photos: photosOf.get(s.id) ?? [],
      };
    });

    return {
      number: version.number,
      doc: publicDoc(parsed.doc, new Set(storeIds)),
      stores,
      categories: cats.map((c) => ({ ...c, name: c.name as LocalizedText })),
    };
  });
});

/**
 * Whether a published store is on the published map, for the store page's
 * "show on map" button. One indexed query on the derived zones index (RLS:
 * published version only), not the whole map per store page view.
 */
export async function storeOnMap(storeId: string): Promise<{ floorKey: string } | null> {
  return withPublicDb(async (tx) => {
    const z = await tx.zone.findFirst({
      where: { storeId, mapVersion: { status: "published" }, store: { status: "published" } },
      select: { floor: { select: { key: true } } },
    });
    return z ? { floorKey: z.floor.key } : null;
  });
}

type ZoneReader = { zone: { findMany: (a: { where: object; select: { storeId: true; floor: { select: { level: true } } }; orderBy: object }) => Promise<{ storeId: string | null; floor: { level: number } }[]> } };

/** The floor of each store that is on the published map (F36: "where is this promotion?"). */
export async function floorLevels(tx: ZoneReader, storeIds: string[]): Promise<Map<string, number>> {
  if (!storeIds.length) return new Map();
  const zones = await tx.zone.findMany({
    where: { storeId: { in: storeIds }, mapVersion: { status: "published" } },
    select: { storeId: true, floor: { select: { level: true } } },
    orderBy: { floor: { level: "desc" } }, // a store on two floors: its lowest one wins below
  });
  return new Map(zones.map((z) => [z.storeId!, z.floor.level]));
}
