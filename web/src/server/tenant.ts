import "server-only";
// Who is using the store cabinet, and for which store (Stage 2B).
// Store membership is read from the database on every request, never from the
// cookie or the form, so removing someone from a store takes effect at once.
import { cache } from "react";
import type { LocalizedText } from "@/lib/catalog";
import { getStaffSession, type StaffSession } from "./auth";
import { withDbContext } from "./db";

export type TenantStore = {
  id: string;
  slug: string;
  name: LocalizedText;
  unit: string | null;
  status: "draft" | "published" | "hidden";
};

export type TenantContext = {
  session: StaffSession;
  /** null: the account is not linked to any store yet (the mall admin links it). */
  store: TenantStore | null;
  /** From store_permissions (S21): the mall can switch catalog editing off for a store. */
  canEditCatalog: boolean;
};

/** The actor every product service call needs. Build it only from getTenant(). */
export type TenantActor = { userId: string; storeId: string; canEditCatalog: boolean };

/**
 * ASSUMPTION (OPEN_QUESTIONS #57): one account works for one store. If an account
 * is linked to several, the oldest store (by id order) is used until a store
 * switcher exists.
 */
export const getTenant = cache(async (): Promise<TenantContext | null> => {
  const session = await getStaffSession("cabinet");
  if (!session) return null;

  // First pass: only "my own membership rows" are visible (store_members_read: user_id = app_user_id()).
  const memberships = await withDbContext({ userId: session.userId, storeIds: [], isMallStaff: false }, (tx) =>
    tx.storeMember.findMany({ where: { userId: session.userId }, select: { storeId: true }, orderBy: { storeId: "asc" } }),
  );
  const storeId = memberships[0]?.storeId;
  if (!storeId) return { session, store: null, canEditCatalog: false };

  return withDbContext({ userId: session.userId, storeIds: [storeId], isMallStaff: false }, async (tx) => {
    const store = await tx.store.findUnique({
      where: { id: storeId },
      select: { id: true, slug: true, name: true, unit: true, status: true, permissions: { select: { canEditCatalog: true } } },
    });
    if (!store) return { session, store: null, canEditCatalog: false };
    const { permissions, ...rest } = store;
    return {
      session,
      store: { ...rest, name: rest.name as LocalizedText },
      // No permissions row yet = the defaults from the schema (catalog editing on).
      canEditCatalog: permissions?.canEditCatalog ?? true,
    };
  });
});

export function tenantActor(t: TenantContext): TenantActor | null {
  return t.store ? { userId: t.session.userId, storeId: t.store.id, canEditCatalog: t.canEditCatalog } : null;
}
