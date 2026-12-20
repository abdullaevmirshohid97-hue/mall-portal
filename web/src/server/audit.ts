import "server-only";
// The audit log page (Stage 7 B; PRD F11, S7, S25). Superadmin only: the log
// holds everyone's changes, including e-mails in invitations. Rows are never
// changed here (the table is append-only); the chain check runs in the database.
import { AUDIT_PAGE, tashkentDayStart, type AuditFilter } from "@/lib/audit";
import type { LocalizedText } from "@/lib/catalog";
import { canAudit } from "@/lib/permissions";
import type { Actor } from "./catalog";
import { prisma, withDbContext } from "./db";

export type AuditRow = {
  id: string;
  at: Date;
  actorId: string | null;
  actorKind: string;
  action: string;
  entity: string;
  entityId: string | null;
  storeId: string | null;
  before: unknown;
  after: unknown;
  ip: string | null;
};

export type AuditPage = {
  rows: AuditRow[];
  /** The id to pass as `before` for the next (older) page, or null at the end. */
  next: string | null;
  people: Map<string, { name: string; email: string }>;
  stores: Map<string, LocalizedText>;
  /** Choices for the filter form. */
  entities: string[];
  actors: { id: string; name: string; email: string }[];
};

const staffCtx = (a: Actor) => ({ userId: a.userId, storeIds: [], isMallStaff: true });

export async function listAudit(a: Actor, f: AuditFilter): Promise<AuditPage | null> {
  if (!canAudit(a.access)) return null;
  return withDbContext(staffCtx(a), async (tx) => {
    const at: { gte?: Date; lt?: Date } = {};
    if (f.from) at.gte = tashkentDayStart(f.from);
    if (f.to) at.lt = new Date(tashkentDayStart(f.to).getTime() + 86_400_000);
    const where = {
      ...(f.entity ? { entity: f.entity } : {}),
      ...(f.action ? { action: { contains: f.action } } : {}),
      ...(f.actor ? { actorId: f.actor } : {}),
      ...(f.store ? { storeId: f.store } : {}),
      ...(f.from || f.to ? { at } : {}),
      ...(f.before !== null ? { id: { lt: f.before } } : {}),
    };
    const [found, entityRows, actorRows, storeRows] = await Promise.all([
      tx.auditLog.findMany({ where, orderBy: { id: "desc" }, take: AUDIT_PAGE + 1 }),
      tx.auditLog.groupBy({ by: ["entity"], orderBy: { entity: "asc" } }),
      tx.auditLog.groupBy({ by: ["actorId"], where: { actorId: { not: null } } }),
      tx.store.findMany({ select: { id: true, name: true } }),
    ]);
    const page = found.slice(0, AUDIT_PAGE);
    // users has no RLS (Better Auth's table): read names with the plain client.
    const ids = [...new Set([...actorRows.map((r) => r.actorId!), ...page.map((r) => r.actorId).filter((x): x is string => !!x)])];
    const users = ids.length ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, email: true } }) : [];
    const people = new Map(users.map((u) => [u.id, { name: u.name, email: u.email }]));
    return {
      rows: page.map((r) => ({
        id: r.id.toString(),
        at: r.at,
        actorId: r.actorId,
        actorKind: r.actorKind,
        action: r.action,
        entity: r.entity,
        entityId: r.entityId,
        storeId: r.storeId,
        before: r.before,
        after: r.after,
        ip: r.ip,
      })),
      next: found.length > AUDIT_PAGE ? page.at(-1)!.id.toString() : null,
      people,
      stores: new Map(storeRows.map((s) => [s.id, s.name as LocalizedText])),
      entities: entityRows.map((r) => r.entity),
      actors: users.filter((u) => actorRows.some((r) => r.actorId === u.id)).sort((x, y) => x.name.localeCompare(y.name)),
    };
  });
}

export type ChainCheck = { ok: boolean; brokenId: string | null; total: number };

/** Re-computes the whole hash chain in the database (S25). */
export async function checkAuditChain(a: Actor): Promise<ChainCheck | null> {
  if (!canAudit(a.access)) return null;
  const r = await withDbContext(staffCtx(a), (tx) => tx.$queryRaw<{ broken_id: bigint | null; total: bigint }[]>`SELECT * FROM audit_log_check()`);
  const row = r[0]!;
  return { ok: row.broken_id === null, brokenId: row.broken_id?.toString() ?? null, total: Number(row.total) };
}
