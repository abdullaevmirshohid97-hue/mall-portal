// Store permission matrix (Stage 2C; PRD F29). Pure: shared by the cabinet,
// the admin form and tests. The table is store_permissions; the superadmin
// edits it per store. Defaults equal the schema defaults.

export const CONTENT_MODES = ["store", "mall", "both"] as const;
export type ContentMode = (typeof CONTENT_MODES)[number];

/** Boolean switches in the order the admin form shows them. */
export const PERM_FLAGS = [
  "canEditInfo",
  "canEditCatalog",
  "requiresReview",
  "canPromote",
  "canPromoCode",
  "canViewSales",
  "canViewAnalytics",
  "canManagePayments",
  "paymentsEnabled",
  "canExportCustomers",
  "pickupEnabled",
  "deliveryEnabled",
] as const;
export type PermFlag = (typeof PERM_FLAGS)[number];

export type StorePerms = { contentMode: ContentMode } & Record<PermFlag, boolean>;

/**
 * Switches that open money or customers' personal data to a store. Changing any
 * of them needs the superadmin's fresh 2FA code (ARCHITECTURE 5.0: "kalit, ruxsat,
 * rol o'zgarishi"), like payment keys do.
 */
export const STEP_UP_FLAGS = ["paymentsEnabled", "canManagePayments", "canViewSales", "canExportCustomers"] as const satisfies readonly PermFlag[];

export function needsStepUp(before: StorePerms, after: StorePerms): boolean {
  return STEP_UP_FLAGS.some((f) => before[f] !== after[f]);
}

export const DEFAULT_STORE_PERMS: StorePerms = {
  contentMode: "both",
  canEditInfo: true,
  canEditCatalog: true,
  requiresReview: true,
  canPromote: true,
  canPromoCode: false,
  canViewSales: false,
  canViewAnalytics: false,
  canManagePayments: false,
  paymentsEnabled: false,
  canExportCustomers: false,
  pickupEnabled: true,
  deliveryEnabled: false,
};

/** Prisma select for exactly the fields of StorePerms. */
export const storePermsSelect = {
  contentMode: true,
  ...Object.fromEntries(PERM_FLAGS.map((f) => [f, true])),
} as { contentMode: true } & Record<PermFlag, true>;

/** The store may change its catalog only if the switch is on and the mall does not run its content alone. */
export function catalogEditable(p: StorePerms): boolean {
  return p.canEditCatalog && p.contentMode !== "mall";
}

/** The store may change its own card (info, interior photos) only if the switch is on and the mall does not run its content alone. */
export function infoEditable(p: StorePerms): boolean {
  return p.canEditInfo && p.contentMode !== "mall";
}

/** Cabinet menu sections a permission can hide. Sections not listed are always shown. */
export type GatedSection = "sales" | "journal" | "customers" | "stock" | "promotions" | "promoCodes" | "orders" | "returns" | "payments";

/** Which gated cabinet sections this store may see (F29: "ruxsat berilgan bo'limlar"). */
export function visibleSections(p: StorePerms): Set<GatedSection> {
  const out = new Set<GatedSection>();
  if (p.canViewSales) {
    // The till, its journal and the store's customers go together (Stage 13–14),
    // and till returns show in "Qaytarishlar".
    out.add("sales");
    out.add("journal");
    out.add("customers");
    out.add("returns");
  }
  if (catalogEditable(p)) out.add("stock");
  if (p.canPromote) out.add("promotions");
  if (p.canPromoCode) out.add("promoCodes");
  if (p.pickupEnabled || p.deliveryEnabled) {
    out.add("orders");
    // Returns follow orders: a store that sells online also takes goods back (Stage 12).
    out.add("returns");
  }
  if (p.canManagePayments) out.add("payments");
  return out;
}

/**
 * Reads the admin form. Checkboxes: present = on, missing = off.
 * Unknown content modes fall back to null (the caller reports an error).
 */
export function parseStorePerms(raw: { contentMode?: unknown; flags: Partial<Record<string, unknown>> }): StorePerms | null {
  const mode = raw.contentMode;
  if (typeof mode !== "string" || !(CONTENT_MODES as readonly string[]).includes(mode)) return null;
  const flags = Object.fromEntries(PERM_FLAGS.map((f) => [f, raw.flags[f] === "on" || raw.flags[f] === true])) as Record<PermFlag, boolean>;
  return { contentMode: mode as ContentMode, ...flags };
}
