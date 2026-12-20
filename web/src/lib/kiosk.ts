// Kiosk flow (Stage 5 C; PRD F35, F15). Pure: the directory a kiosk shows after
// "Qayerga borasiz?", its search, and the idle rule. Used by KioskFlow and tests.
import { pickText, type TextLocale } from "./catalog";
import type { DirectoryCategory } from "./directory";
import { levelLabel, sortedFloors, type MapDoc } from "./map/doc";
import { startZones } from "./map/route";
import { matchesWords, queryWords, searchKeyOf } from "./search";

/** No touch for this long and the kiosk goes back to the ads (#78: 60 s, customer 2026-12-15). */
export const KIOSK_IDLE_MS = 60_000;

/** On-screen keyboard rows. Search keys are Latin, so both layouts find the same stores. */
export const KEYBOARDS = {
  latin: ["1234567890", "qwertyuiop", "asdfghjkl", "zxcvbnm"],
  cyrillic: ["йцукенгшўз", "фқвапролдж", "ячсмитьбю", "ғҳхъэё"],
} as const;
export type KeyboardLayout = keyof typeof KEYBOARDS;

/** Longest query the kiosk keyboard types (the search looks at 80). */
export const KIOSK_QUERY_MAX = 40;

export type KioskStore = {
  id: string;
  slug: string;
  name: string;
  unit: string | null;
  logoUrl: string | null;
  floor: string;
  categoryIds: string[];
  /** Search key: every language of the name, the unit and the categories. */
  key: string;
};

type MapStore = { id: string; slug: string; name: unknown; unit: string | null; logoUrl: string | null; categoryIds: string[] };

/**
 * Stores that are on the published map (a store without a zone cannot be
 * routed to), once each, by name. The floor is where its first zone is.
 */
export function kioskStores(doc: MapDoc, stores: readonly MapStore[], categories: readonly DirectoryCategory[], locale: TextLocale): KioskStore[] {
  const byId = new Map(stores.map((s) => [s.id, s]));
  const catName = new Map(categories.map((c) => [c.id, c.name]));
  const out = new Map<string, KioskStore>();
  for (const floor of sortedFloors(doc)) {
    const floorName = pickText(floor.name, locale) || levelLabel(floor.level);
    for (const zone of floor.zones) {
      const s = zone.type === "store" && zone.storeId ? byId.get(zone.storeId) : undefined;
      if (!s || out.has(s.id)) continue;
      const cats = s.categoryIds.flatMap((id) => Object.values(catName.get(id) ?? {}));
      out.set(s.id, {
        id: s.id,
        slug: s.slug,
        name: pickText(s.name, locale),
        unit: s.unit,
        logoUrl: s.logoUrl,
        floor: floorName,
        categoryIds: s.categoryIds,
        key: searchKeyOf(s.name as Record<string, string>, s.unit, ...cats),
      });
    }
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name, "uz"));
}

/** The stores matching the typed text and the chosen category (both optional). */
export function filterKiosk(list: readonly KioskStore[], query: string, categoryId: string | null): KioskStore[] {
  const words = queryWords(query);
  return list.filter((s) => (!categoryId || s.categoryIds.includes(categoryId)) && matchesWords(s.key, words));
}

/** Categories that have at least one store on the map, by name. */
export function kioskCategories(list: readonly KioskStore[], categories: readonly DirectoryCategory[], locale: TextLocale): { id: string; name: string }[] {
  const used = new Set(list.flatMap((s) => s.categoryIds));
  return categories
    .filter((c) => used.has(c.id))
    .map((c) => ({ id: c.id, name: pickText(c.name, locale) }))
    .sort((a, b) => a.name.localeCompare(b.name, "uz"));
}

/** The kiosk's "you are here": its zone if that is still an entrance or QR zone of the map. */
export function kioskStart(doc: MapDoc, zoneKey: string | null): string | null {
  if (!zoneKey) return null;
  return startZones(doc).some((x) => x.zone.id === zoneKey) ? zoneKey : null;
}
