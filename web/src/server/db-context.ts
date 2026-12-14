// Pure helpers for the RLS request context (no database import, unit-testable).

export type DbContext = {
  userId: string | null;
  /** Stores the user is a member of (from store_members, never from request input). */
  storeIds: string[];
  /** Mall staff (superadmin, content manager, analyst) see all stores. */
  isMallStaff: boolean;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** ["a", "b"] -> "{a,b}" for a Postgres uuid[] literal; rejects anything that is not a UUID. */
export function toPgUuidArray(ids: string[]): string {
  for (const id of ids) {
    if (!UUID.test(id)) throw new Error(`Not a UUID: ${id}`);
  }
  return `{${ids.join(",")}}`;
}
