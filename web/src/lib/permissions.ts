// What a signed-in staff member may do in the admin panel (F48, decisions 2026-12-15).
// The database knows only the kind (users.role: superadmin, staff, tenant); what a
// "staff" member may do comes from their role row (roles.sections), read on every
// request, so an edited role applies at once.
// ASSUMPTION (decisions 2026-12-15): some powers stay with the superadmin whatever a
// role says: deleting, the store permission matrix (F29), publishing the map (#66)
// and managing staff and roles.
// Checked on the server for every action; the UI only hides what is not allowed.

/**
 * Admin sections a role can open. "promotions" (Stage 4) covers mall campaigns and
 * promo codes (a mall-wide code is real money, so it is not part of "catalog");
 * QR points belong to "map" (a sticker is a place on the map). "screens" (Stage 5):
 * ads, playlists and screen status; registering and pairing a device is the superadmin's.
 * "analytics" (Stage 7, F12): the site and bot report; read only, so "view" and "edit" mean the same.
 */
export const SECTIONS = ["catalog", "moderation", "map", "promotions", "screens", "analytics"] as const;
export type Section = (typeof SECTIONS)[number];

export const LEVELS = ["none", "view", "edit"] as const;
export type Level = (typeof LEVELS)[number];

export type SectionLevels = Readonly<Record<Section, Level>>;

export type Access = { readonly superadmin: boolean; readonly sections: SectionLevels };

const RANK: Record<Level, number> = { none: 0, view: 1, edit: 2 };

const allAt = (level: Level): SectionLevels =>
  Object.fromEntries(SECTIONS.map((s) => [s, level])) as Record<Section, Level>;

export const NO_ACCESS: Access = Object.freeze({ superadmin: false, sections: Object.freeze(allAt("none")) });
export const SUPERADMIN_ACCESS: Access = Object.freeze({ superadmin: true, sections: Object.freeze(allAt("edit")) });

/**
 * The two roles that existed before the builder, seeded by the migration
 * 20261215120000_roles with the same rights (keep both in sync).
 * The analyst does not see the review queue: deciding there was always an edit.
 */
export const BUILTIN_ROLES: Readonly<Record<"content_manager" | "analyst", SectionLevels>> = {
  content_manager: { catalog: "edit", moderation: "edit", map: "edit", promotions: "edit", screens: "none", analytics: "none" },
  analyst: { catalog: "view", moderation: "none", map: "view", promotions: "view", screens: "none", analytics: "view" },
};

const isLevel = (v: unknown): v is Level => typeof v === "string" && (LEVELS as readonly string[]).includes(v);

/**
 * roles.sections from the database (or a form) -> a full, safe map.
 * Unknown sections are dropped and a bad value means "none": a typo never grants anything.
 */
export function parseSections(raw: unknown): SectionLevels {
  const out = allAt("none") as Record<Section, Level>;
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    for (const s of SECTIONS) {
      // hasOwn: "__proto__" or an inherited key must not count.
      const v = Object.hasOwn(raw, s) ? (raw as Record<string, unknown>)[s] : undefined;
      if (isLevel(v)) out[s] = v;
    }
  }
  return out;
}

/** The kind from users.role plus the role's sections -> what this person may do. */
export function accessFor(kind: unknown, sections: unknown): Access {
  if (kind === "superadmin") return SUPERADMIN_ACCESS;
  if (kind === "staff") return { superadmin: false, sections: parseSections(sections) };
  return NO_ACCESS; // tenants, unknown kinds, no session
}

export function canSection(a: Access, section: Section, level: Exclude<Level, "none">): boolean {
  return a.superadmin || RANK[a.sections[section]] >= RANK[level];
}

/** True when the person may open at least one admin section (else the panel is empty). */
export function hasAnySection(a: Access): boolean {
  return a.superadmin || SECTIONS.some((s) => a.sections[s] !== "none");
}

// --- Checks the services call -------------------------------------------------------

export type CatalogAction = "view" | "edit" | "delete" | "permissions";

/** Stores and categories. Delete and the permission matrix: superadmin only. */
export function canCatalog(a: Access, action: CatalogAction): boolean {
  if (action === "delete" || action === "permissions") return a.superadmin;
  return canSection(a, "catalog", action);
}

/** The mall review queue (F9, F51): approving or sending back needs edit. */
export function canReview(a: Access): boolean {
  return canSection(a, "moderation", "edit");
}

// Map editor (F18, #66): a role with map "edit" changes the draft; only the
// superadmin publishes ("putting anything live is the superadmin's call").
export type MapAction = "view" | "edit" | "publish";

export function canMap(a: Access, action: MapAction): boolean {
  if (action === "publish") return a.superadmin;
  return canSection(a, "map", action);
}

/** Mall campaigns, hiding store promotions and promo codes (F6, F27). Deleting stays with the superadmin. */
export function canPromotions(a: Access, action: CatalogAction): boolean {
  if (action === "delete" || action === "permissions") return a.superadmin;
  return canSection(a, "promotions", action);
}

/** Screens (F34): view/edit for ads and playlists; adding, pairing and unpairing devices is the superadmin's. */
export type ScreenAction = "view" | "edit" | "devices";

export function canScreens(a: Access, action: ScreenAction): boolean {
  if (action === "devices") return a.superadmin;
  return canSection(a, "screens", action);
}

/** Site and bot analytics (F12): a report, nothing to change. */
export function canAnalytics(a: Access): boolean {
  return canSection(a, "analytics", "view");
}

/** The audit log (F11, S7): who changed what. Superadmin only. */
export function canAudit(a: Access): boolean {
  return a.superadmin;
}

/** Stores' payment keys (F31): only the superadmin sees the overview and may revoke. */
export function canPayments(a: Access): boolean {
  return a.superadmin;
}

/** Staff accounts, roles and invitations (F48). */
export function canManageStaff(a: Access): boolean {
  return a.superadmin;
}
