// Public store directory (Stage 2D; PRD F2, F3). Pure, so the filter is unit-tested.
// Search runs in memory: a mall has at most a few hundred stores (decisions
// 2026-12-14), and one key per text makes Latin, Cyrillic and Russian queries agree.
import { pickText, type LocalizedText, type TextLocale } from "./catalog";
import { matchesWords, queryWords, searchKeyOf } from "./search";

export type DirectoryStore = {
  slug: string;
  name: LocalizedText;
  unit: string | null;
  logoUrl: string | null;
  categoryIds: string[];
};

export type DirectoryCategory = { id: string; slug: string; name: LocalizedText };

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** A store or category slug from the URL; anything else is treated as "not found". */
export function cleanSlug(raw: string | undefined): string | null {
  return raw && raw.length <= 64 && SLUG.test(raw) ? raw : null;
}

/**
 * Stores whose name (any language), unit or category name (any language) contains
 * every word of the query, optionally only in one category; sorted by name in
 * the visitor's language.
 */
export function filterStores(
  stores: readonly DirectoryStore[],
  categories: readonly DirectoryCategory[],
  opts: { q?: string; categoryId?: string | null; locale: TextLocale },
): DirectoryStore[] {
  const words = queryWords(opts.q ?? "");
  const catName = new Map(categories.map((c) => [c.id, c.name]));
  return stores
    .filter((s) => !opts.categoryId || s.categoryIds.includes(opts.categoryId))
    .filter((s) => {
      if (words.length === 0) return true;
      const key = searchKeyOf(s.name, s.unit ?? "", ...s.categoryIds.map((id) => searchKeyOf(catName.get(id) ?? {})));
      return matchesWords(key, words);
    })
    .sort((a, b) => pickText(a.name, opts.locale).localeCompare(pickText(b.name, opts.locale), opts.locale === "ru" ? "ru" : "uz"));
}
