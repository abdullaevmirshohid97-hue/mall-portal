// Pure helpers for the RLS request context (no database import, unit-testable).

export type DbContext = {
  userId: string | null;
  /** Stores the user is a member of (from store_members, never from request input). */
  storeIds: string[];
  /** Mall staff (superadmin and staff of any role) see all stores. */
  isMallStaff: boolean;
  /** A paired screen device (Stage 5), only after its token was checked. */
  screenId?: string | null;
  /** A signed-in site customer (Stage 10), only after the session cookie was checked. */
  customerId?: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** ["a", "b"] -> "{a,b}" for a Postgres uuid[] literal; rejects anything that is not a UUID. */
export function toPgUuidArray(ids: string[]): string {
  for (const id of ids) {
    if (!UUID.test(id)) throw new Error(`Not a UUID: ${id}`);
  }
  return `{${ids.join(",")}}`;
}

/** One UUID for a set_config value; throws on anything else. */
export function toPgUuid(id: string): string {
  if (!UUID.test(id)) throw new Error(`Not a UUID: ${id}`);
  return id;
}
