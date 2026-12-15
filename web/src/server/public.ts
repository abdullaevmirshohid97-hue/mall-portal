import "server-only";
// Public site reads (Stage 2D; PRD F2, F3). Every query runs through
// withPublicDb: no user, no store, not staff, so RLS shows only published
// stores and published products of published stores. Nothing here writes.
//
// Inside one transaction each query loads at most one relation: Prisma runs
// several relation queries of one select in parallel on the same connection,
// which pg warns about (docs/lessons.md).
import { cache } from "react";
import type { LocalizedText } from "@/lib/catalog";
import { cleanSlug, type DirectoryCategory, type DirectoryStore } from "@/lib/directory";
import { withPublicDb } from "./db";

/** Published stores and the categories that have at least one of them. */
export async function listDirectory(): Promise<{ stores: DirectoryStore[]; categories: DirectoryCategory[] }> {
  return withPublicDb(async (tx) => {
    const rows = await tx.store.findMany({
      where: { status: "published" },
      select: { slug: true, name: true, unit: true, logoUrl: true, categories: { select: { categoryId: true } } },
    });
    const stores = rows.map((s) => ({
      slug: s.slug,
      name: s.name as LocalizedText,
      unit: s.unit,
      logoUrl: s.logoUrl,
      categoryIds: s.categories.map((c) => c.categoryId),
    }));
    const used = [...new Set(stores.flatMap((s) => s.categoryIds))];
    const cats = used.length
      ? await tx.category.findMany({ where: { id: { in: used } }, select: { id: true, slug: true, name: true }, orderBy: [{ sortOrder: "asc" }, { slug: "asc" }] })
      : [];
    return { stores, categories: cats.map((c) => ({ ...c, name: c.name as LocalizedText })) };
  });
}

/** Most products one store page loads; the rest wait for pagination (TODOS). */
export const MAX_PUBLIC_PRODUCTS = 240;

export type PublicPhoto = { id: string; widths: number[]; width: number; height: number };
export type PublicProduct = {
  id: string;
  name: LocalizedText;
  description: LocalizedText;
  priceUzs: number;
  salePriceUzs: number | null;
  inStock: boolean;
  photos: PublicPhoto[];
};
export type PublicStore = {
  id: string;
  slug: string;
  name: LocalizedText;
  description: LocalizedText;
  unit: string | null;
  phone: string | null;
  telegram: string | null;
  hours: { open: string; close: string } | null;
  logoUrl: string | null;
  categories: DirectoryCategory[];
  products: PublicProduct[];
};

/** One published store with its published products, or null (unknown, draft or hidden: all look the same). */
// cache(): the page body and generateMetadata ask for the same store in one request.
export const getPublicStore = cache(async (rawSlug: string): Promise<PublicStore | null> => {
  const slug = cleanSlug(rawSlug);
  if (!slug) return null;
  return withPublicDb(async (tx) => {
    const store = await tx.store.findFirst({
      where: { slug, status: "published" },
      select: {
        id: true,
        slug: true,
        name: true,
        description: true,
        unit: true,
        phone: true,
        telegram: true,
        openingHours: true,
        logoUrl: true,
        categories: { select: { categoryId: true } },
      },
    });
    if (!store) return null;
    const categoryIds = store.categories.map((c) => c.categoryId);
    const cats = categoryIds.length
      ? await tx.category.findMany({ where: { id: { in: categoryIds } }, select: { id: true, slug: true, name: true }, orderBy: [{ sortOrder: "asc" }, { slug: "asc" }] })
      : [];
    const products = await tx.product.findMany({
      where: { storeId: store.id, status: "published" },
      select: { id: true, name: true, description: true, priceUzs: true, salePriceUzs: true, inStock: true },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
      // Bounded work per anonymous request until the page gets pagination (TODOS).
      take: MAX_PUBLIC_PRODUCTS,
    });
    const images = products.length
      ? await tx.productImage.findMany({
          where: { productId: { in: products.map((p) => p.id) } },
          select: { id: true, productId: true, widths: true, width: true, height: true },
          orderBy: [{ position: "asc" }, { createdAt: "asc" }],
        })
      : [];
    const byProduct = new Map<string, PublicPhoto[]>();
    for (const { productId, ...photo } of images) byProduct.set(productId, [...(byProduct.get(productId) ?? []), photo]);

    const h = store.openingHours as { daily?: { open?: string; close?: string } } | null;
    return {
      id: store.id,
      slug: store.slug,
      name: store.name as LocalizedText,
      description: (store.description ?? {}) as LocalizedText,
      unit: store.unit,
      phone: store.phone,
      telegram: store.telegram,
      hours: h?.daily?.open && h.daily.close ? { open: h.daily.open, close: h.daily.close } : null,
      logoUrl: store.logoUrl,
      categories: cats.map((c) => ({ ...c, name: c.name as LocalizedText })),
      // A published product always has a photo (publish rule), but a photo-less one never breaks the page.
      products: products.map((p) => ({
        ...p,
        name: p.name as LocalizedText,
        description: (p.description ?? {}) as LocalizedText,
        photos: byProduct.get(p.id) ?? [],
      })),
    };
  });
});
