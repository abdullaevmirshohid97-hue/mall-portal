// What each mall staff role may do in the admin catalog (stores, categories).
// ASSUMPTION (decisions 2026-12-14): only the superadmin deletes; the content
// manager creates, edits, publishes and hides; the analyst only reads.
// "permissions" = the store permission matrix (F29): superadmin only, because it
// decides what a tenant may do and whether its products skip mall review.
// Checked on the server for every action; the UI only hides what is not allowed.

export type CatalogAction = "view" | "edit" | "delete" | "permissions";

const CATALOG: Record<string, readonly CatalogAction[]> = {
  superadmin: ["view", "edit", "delete", "permissions"],
  content_manager: ["view", "edit"],
  analyst: ["view"],
};

export function canCatalog(role: string, action: CatalogAction): boolean {
  // hasOwn: a role string like "__proto__" must not reach Object.prototype.
  return Object.hasOwn(CATALOG, role) && CATALOG[role].includes(action);
}

// Map editor (F18, #66): superadmin and content manager edit the draft; only the
// superadmin publishes ("putting anything live is the superadmin's call").
export type MapAction = "view" | "edit" | "publish";

const MAP: Record<string, readonly MapAction[]> = {
  superadmin: ["view", "edit", "publish"],
  content_manager: ["view", "edit"],
  analyst: ["view"],
};

export function canMap(role: string, action: MapAction): boolean {
  return Object.hasOwn(MAP, role) && MAP[role].includes(action);
}
