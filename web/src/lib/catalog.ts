// Store and category rules for the admin catalog (Stage 2A; PRD F5, F10, F20).
// Pure: no database, so the rules are unit-tested and shared by server and forms.
import { z } from "zod";
import { searchKeyOf } from "./search";

export const TEXT_LOCALES = ["uz", "cy", "ru"] as const;
export type TextLocale = (typeof TEXT_LOCALES)[number];
export type LocalizedText = Partial<Record<TextLocale, string>>;

export const STORE_STATUSES = ["draft", "published", "hidden"] as const;
export type StoreStatus = (typeof STORE_STATUSES)[number];

/** Narrows the DB enum (which also has "pending", for products) to a store status. */
export function storeStatus(s: string): StoreStatus {
  return (STORE_STATUSES as readonly string[]).includes(s) ? (s as StoreStatus) : "draft";
}

/** Error codes are i18n keys under catalog.errors. */
export type FieldErrors = Record<string, string>;

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** "Oʻzbek Moda Uyi" -> "ozbek-moda-uyi". Latin only; empty if nothing usable is left. */
export function slugify(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[ʻʼ'`’‘]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
}

/** "+998 (90) 123-45-67" -> "+998901234567"; null if it is not an Uzbek number. */
export function normalizePhone(raw: string): string | null {
  const digits = raw.replace(/[\s()\-.]/g, "");
  const full = digits.startsWith("+") ? digits : digits.length === 9 ? `+998${digits}` : `+${digits}`;
  return /^\+998\d{9}$/.test(full) ? full : null;
}

/** "@shop", "shop", "https://t.me/shop" -> "@shop"; null if invalid. */
export function normalizeTelegram(raw: string): string | null {
  const name = raw.trim().replace(/^(?:https?:\/\/)?(?:t\.me|telegram\.me)\//i, "").replace(/^@/, "");
  return /^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(name) ? `@${name}` : null;
}

export const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max, "tooLong")
    .transform((v) => (v === "" ? undefined : v));

export const localized = (max: number) =>
  z.object({ uz: text(max).optional(), cy: text(max).optional(), ru: text(max).optional() });

const storeShape = z.object({
  name: localized(120),
  description: localized(2000),
  slug: text(60).optional(),
  unit: text(20).optional(),
  phone: text(40).optional(),
  telegram: text(80).optional(),
  open: text(5).optional(),
  close: text(5).optional(),
  status: z.enum(STORE_STATUSES).default("draft"),
  categoryIds: z.array(z.uuid("invalid")).max(20, "tooLong").default([]),
});

export type StoreInput = {
  name: LocalizedText;
  description: LocalizedText;
  slug: string;
  unit?: string;
  phone?: string;
  telegram?: string;
  openingHours?: { daily: { open: string; close: string } };
  logoUrl?: string | null;
  status: StoreStatus;
  categoryIds: string[];
};

export type Parsed<T> = { ok: true; value: T } | { ok: false; errors: FieldErrors };

export function zodErrors(error: z.ZodError): FieldErrors {
  const errors: FieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".");
    if (!errors[key]) errors[key] = issue.message === "tooLong" || issue.message === "invalid" ? issue.message : "invalid";
  }
  return errors;
}

/** Validates and normalizes a store form. Only name.uz is required for a draft. */
export function parseStoreInput(raw: unknown): Parsed<StoreInput> {
  const result = storeShape.safeParse(raw);
  if (!result.success) return { ok: false, errors: zodErrors(result.error) };
  const v = result.data;
  const errors: FieldErrors = {};

  if (!v.name.uz) errors["name.uz"] = "required";
  const slug = v.slug ?? slugify(v.name.uz ?? "");
  // An empty slug is derived from name.uz: only report it when a name exists.
  if (!slug) {
    if (v.name.uz) errors.slug = "required";
  } else if (!SLUG.test(slug)) errors.slug = "slugInvalid";

  const phone = v.phone ? normalizePhone(v.phone) ?? undefined : undefined;
  if (v.phone && !phone) errors.phone = "phoneInvalid";
  const telegram = v.telegram ? normalizeTelegram(v.telegram) ?? undefined : undefined;
  if (v.telegram && !telegram) errors.telegram = "telegramInvalid";

  let openingHours: StoreInput["openingHours"];
  if (v.open || v.close) {
    if (!v.open || !TIME.test(v.open)) errors.open = "timeInvalid";
    if (!v.close || !TIME.test(v.close)) errors.close = "timeInvalid";
    if (!errors.open && !errors.close) openingHours = { daily: { open: v.open!, close: v.close! } };
  }

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      name: v.name,
      description: v.description,
      slug,
      unit: v.unit,
      phone,
      telegram,
      openingHours,
      status: v.status,
      categoryIds: [...new Set(v.categoryIds)],
    },
  };
}

/** Card standard (F20). Every item weighs the same in the completeness percent. */
export const CARD_ITEMS = ["names", "descriptions", "logo", "unit", "contact", "hours", "category"] as const;
export type CardItem = (typeof CARD_ITEMS)[number];
/** ASSUMPTION (OPEN_QUESTIONS #45): what must be filled before a store can be published. */
export const REQUIRED_FOR_PUBLISH: readonly CardItem[] = ["names", "unit", "category"];

export type CardFields = Pick<StoreInput, "name" | "description" | "unit" | "phone" | "telegram" | "openingHours" | "logoUrl" | "categoryIds">;

const allLocales = (t: LocalizedText | undefined) => TEXT_LOCALES.every((l) => !!t?.[l]?.trim());

export function missingCardItems(card: CardFields): CardItem[] {
  const done: Record<CardItem, boolean> = {
    names: allLocales(card.name),
    descriptions: allLocales(card.description),
    logo: !!card.logoUrl,
    unit: !!card.unit,
    contact: !!(card.phone || card.telegram),
    hours: !!card.openingHours,
    category: card.categoryIds.length > 0,
  };
  return CARD_ITEMS.filter((item) => !done[item]);
}

export function completeness(card: CardFields): number {
  return Math.round(((CARD_ITEMS.length - missingCardItems(card).length) / CARD_ITEMS.length) * 100);
}

export function missingForPublish(card: CardFields): CardItem[] {
  const missing = missingCardItems(card);
  return REQUIRED_FOR_PUBLISH.filter((item) => missing.includes(item));
}

/** Search key of all names and the unit number: Latin, Cyrillic and Russian in one form (src/lib/search.ts). */
export function buildSearchText(name: LocalizedText, unit?: string): string {
  return searchKeyOf(name, unit);
}

const categoryShape = z.object({
  name: localized(60),
  slug: text(60).optional(),
  sortOrder: z.coerce.number().int("invalid").min(0, "invalid").max(9999, "invalid").default(0),
});

export type CategoryInput = { name: LocalizedText; slug: string; sortOrder: number };

/** A category needs its name in all three languages: it is shown as a filter. */
export function parseCategoryInput(raw: unknown): Parsed<CategoryInput> {
  const result = categoryShape.safeParse(raw);
  if (!result.success) return { ok: false, errors: zodErrors(result.error) };
  const v = result.data;
  const errors: FieldErrors = {};
  for (const l of TEXT_LOCALES) if (!v.name[l]) errors[`name.${l}`] = "required";
  const slug = v.slug ?? slugify(v.name.uz ?? "");
  // An empty slug is derived from name.uz: only report it when a name exists.
  if (!slug) {
    if (v.name.uz) errors.slug = "required";
  } else if (!SLUG.test(slug)) errors.slug = "slugInvalid";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { name: v.name, slug, sortOrder: v.sortOrder } };
}

/** The name in the wanted language, falling back to Latin Uzbek, then any. */
export function pickText(t: unknown, locale: TextLocale): string {
  const obj = (t && typeof t === "object" ? t : {}) as LocalizedText;
  return obj[locale] || obj.uz || obj.cy || obj.ru || "";
}
