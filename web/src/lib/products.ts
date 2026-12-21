// Store catalog rules (Stage 2B; PRD F21, F38, F39). Pure: shared by the
// server, the cabinet forms and tests.
import { z } from "zod";
import { searchKeyOf } from "./search";
import { localized, STORE_STATUSES, text, zodErrors, type FieldErrors, type LocalizedText, type Parsed, type StoreStatus } from "./catalog";

export type ProductStatus = StoreStatus;
export const PRODUCT_STATUSES = STORE_STATUSES;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Highest price we accept (fits a Postgres integer with room to spare). */
export const MAX_PRICE_UZS = 2_000_000_000;

/** "1 290 000", "1,290,000", "1290000 so'm" -> 1290000; null if not a whole positive number. */
export function parsePrice(raw: string | undefined): number | null {
  if (raw === undefined) return null;
  const digits = raw.replace(/so['ʻ’]?m|сўм|сум|uzs/gi, "").replace(/[\s,.  ]/g, "");
  if (!/^\d{1,10}$/.test(digits)) return null;
  const n = Number(digits);
  return n > 0 && n <= MAX_PRICE_UZS ? n : null;
}

const productShape = z.object({
  name: localized(120),
  description: localized(2000),
  price: text(20).optional(),
  salePrice: text(20).optional(),
  mxik: text(30).optional(),
  packageCode: text(30).optional(),
  vatPercent: text(5).optional(),
  categoryId: text(64).optional(),
  inStock: z.boolean().default(true),
  status: z.enum(PRODUCT_STATUSES).default("draft"),
});

export type ProductInput = {
  name: LocalizedText;
  description: LocalizedText;
  priceUzs: number;
  salePriceUzs: number | null;
  mxik: string | null;
  packageCode: string | null;
  vatPercent: number | null;
  categoryId: string | null;
  inStock: boolean;
  status: ProductStatus;
};

/**
 * Validates a product form. A draft needs the Latin name and a price; the rest
 * is optional. Error codes are i18n keys under products.errors / catalog.errors.
 */
export function parseProductInput(raw: unknown): Parsed<ProductInput> {
  const result = productShape.safeParse(raw);
  if (!result.success) return { ok: false, errors: zodErrors(result.error) };
  const v = result.data;
  const errors: FieldErrors = {};

  if (!v.name.uz) errors["name.uz"] = "required";
  const price = parsePrice(v.price);
  if (v.price === undefined) errors.price = "required";
  else if (price === null) errors.price = "priceInvalid";

  let sale: number | null = null;
  if (v.salePrice !== undefined) {
    sale = parsePrice(v.salePrice);
    if (sale === null) errors.salePrice = "priceInvalid";
    else if (price !== null && sale >= price) errors.salePrice = "saleNotLower";
  }

  const mxik = v.mxik?.replace(/\s/g, "") ?? null;
  if (mxik !== null && !/^\d{17}$/.test(mxik)) errors.mxik = "mxikInvalid";
  // Receipt fields (Stage 11): optional for the catalogue, required for online payment.
  const packageCode = v.packageCode?.replace(/\s/g, "") || null;
  if (packageCode !== null && !/^\d{1,20}$/.test(packageCode)) errors.packageCode = "packageCodeInvalid";
  const vatPercent = v.vatPercent === undefined || v.vatPercent === "" ? null : Number(v.vatPercent);
  if (vatPercent !== null && !(Number.isInteger(vatPercent) && vatPercent >= 0 && vatPercent <= 30)) errors.vatPercent = "vatInvalid";
  // Checked here, not in the zod shape, so one bad field never hides the others.
  if (v.categoryId !== undefined && !UUID.test(v.categoryId)) errors.categoryId = "invalid";

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      name: v.name,
      description: v.description,
      priceUzs: price!,
      salePriceUzs: sale,
      mxik,
      packageCode,
      vatPercent,
      categoryId: v.categoryId ?? null,
      inStock: v.inStock,
      status: v.status,
    },
  };
}

export type PublishGap = "name" | "price" | "image";

/**
 * What still blocks showing the product on the site (ASSUMPTION, OPEN_QUESTIONS #56):
 * the Latin name, a price and at least one photo. Cyrillic and Russian names
 * fall back to Latin, so they are not required.
 */
export function productPublishGaps(p: { name: LocalizedText; priceUzs: number | null; imageCount: number }): PublishGap[] {
  const gaps: PublishGap[] = [];
  if (!p.name.uz) gaps.push("name");
  if (!p.priceUzs) gaps.push("price");
  if (p.imageCount < 1) gaps.push("image");
  return gaps;
}

/** Lowercased names in all languages for the store's own search. */
export function productSearchText(name: LocalizedText): string {
  return searchKeyOf(name);
}

/**
 * New `position` values after the user dragged cards into `orderedIds`.
 * Only ids that belong to the store (`known`) are kept, each once; products the
 * client did not send keep their relative order after the sent ones.
 */
export function reorderPositions(known: readonly string[], orderedIds: readonly string[]): Map<string, number> {
  const knownSet = new Set(known);
  const seen = new Set<string>();
  const order: string[] = [];
  for (const id of orderedIds) {
    if (knownSet.has(id) && !seen.has(id)) {
      seen.add(id);
      order.push(id);
    }
  }
  for (const id of known) if (!seen.has(id)) order.push(id);
  return new Map(order.map((id, i) => [id, (i + 1) * 10]));
}

/** "1290000" -> "1 290 000" (narrow no-break spaces, as people write it in Uzbekistan). */
export function formatUzs(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}
