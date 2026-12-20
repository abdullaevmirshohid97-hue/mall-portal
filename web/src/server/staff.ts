import "server-only";
// Mall staff and roles (Stage 4 E2, F48). Superadmin only (canManageStaff), checked
// here for every call; the pages only hide what is not allowed.
// Rules the database keeps as well: built-in roles are never deleted, a role in use
// is never deleted (FK RESTRICT), staff always have a role, and changing someone's
// role or disabling them ends their sessions (trigger).
// ASSUMPTION (decisions 2026-12-15): only accounts of kind "staff" are managed here;
// superadmins are created and changed from the command line, and nobody changes
// or disables their own account.
import { Prisma } from "@/generated/prisma/client";
import type { FieldErrors, LocalizedText } from "@/lib/catalog";
import { canManageStaff, parseSections, type SectionLevels } from "@/lib/permissions";
import { parseRoleInput } from "@/lib/staff";
import type { ActionResult, Actor } from "./catalog";
import { withDbContext } from "./db";

export type { ActionResult, Actor };

type Tx = Parameters<Parameters<typeof withDbContext>[1]>[0];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail = (errors: FieldErrors): ActionResult => ({ ok: false, errors });
const FORBIDDEN = fail({ _form: "forbidden" });
const NOT_FOUND = fail({ _form: "notFound" });
const ctx = (a: Actor) => ({ userId: a.userId, storeIds: [], isMallStaff: true });
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;

async function audit(tx: Tx, a: Actor, action: string, entity: "role" | "user", entityId: string, before: unknown, after: unknown) {
  await tx.auditLog.create({
    data: {
      actorId: a.userId,
      actorKind: "staff",
      action,
      entity,
      entityId,
      before: before === null ? Prisma.DbNull : json(before),
      after: after === null ? Prisma.DbNull : json(after),
    },
  });
}

// ------------------------------------------------------------------ roles

export type RoleRow = {
  id: string;
  systemKey: string | null;
  name: LocalizedText;
  sections: SectionLevels;
  userCount: number;
};

const roleSelect = { id: true, systemKey: true, name: true, sections: true, _count: { select: { users: true } } } as const;

function toRow(r: { id: string; systemKey: string | null; name: unknown; sections: unknown; _count: { users: number } }): RoleRow {
  return { id: r.id, systemKey: r.systemKey, name: r.name as LocalizedText, sections: parseSections(r.sections), userCount: r._count.users };
}

/** Built-in roles first, then the rest by creation time. Null: not allowed. */
export async function listRoles(a: Actor): Promise<RoleRow[] | null> {
  if (!canManageStaff(a.access)) return null;
  const rows = await withDbContext(ctx(a), (tx) =>
    tx.role.findMany({ select: roleSelect, orderBy: [{ systemKey: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }] }),
  );
  return rows.map(toRow);
}

export async function getRole(a: Actor, id: string): Promise<RoleRow | null> {
  if (!canManageStaff(a.access) || !UUID.test(id)) return null;
  const row = await withDbContext(ctx(a), (tx) => tx.role.findUnique({ where: { id }, select: roleSelect }));
  return row ? toRow(row) : null;
}

export async function createRole(a: Actor, raw: unknown): Promise<ActionResult> {
  if (!canManageStaff(a.access)) return FORBIDDEN;
  const parsed = parseRoleInput(raw);
  if (!parsed.ok) return fail(parsed.errors);
  return withDbContext(ctx(a), async (tx) => {
    const role = await tx.role.create({
      data: { name: parsed.value.name, sections: parsed.value.sections, createdById: a.userId },
    });
    await audit(tx, a, "role.create", "role", role.id, null, role);
    return { ok: true, id: role.id } as const;
  });
}

/** Takes effect on the next request of everyone with this role (no sign-out needed). */
export async function updateRole(a: Actor, id: string, raw: unknown): Promise<ActionResult> {
  if (!canManageStaff(a.access)) return FORBIDDEN;
  if (!UUID.test(id)) return NOT_FOUND;
  const parsed = parseRoleInput(raw);
  if (!parsed.ok) return fail(parsed.errors);
  return withDbContext(ctx(a), async (tx) => {
    const before = await tx.role.findUnique({ where: { id } });
    if (!before) return NOT_FOUND;
    const after = await tx.role.update({ where: { id }, data: { name: parsed.value.name, sections: parsed.value.sections } });
    await audit(tx, a, "role.update", "role", id, before, after);
    return { ok: true, id } as const;
  });
}

export async function deleteRole(a: Actor, id: string): Promise<ActionResult> {
  if (!canManageStaff(a.access)) return FORBIDDEN;
  if (!UUID.test(id)) return NOT_FOUND;
  try {
    return await withDbContext(ctx(a), async (tx) => {
      const before = await tx.role.findUnique({ where: { id }, include: { _count: { select: { users: true } } } });
      if (!before) return NOT_FOUND;
      if (before.systemKey) return fail({ _form: "roleBuiltIn" });
      if (before._count.users > 0) return fail({ _form: "roleInUse" });
      await tx.role.delete({ where: { id } });
      await audit(tx, a, "role.delete", "role", id, before, null);
      return { ok: true, id } as const;
    });
  } catch (error) {
    // Someone was given this role between the count and the delete (FK RESTRICT).
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") return fail({ _form: "roleInUse" });
    throw error;
  }
}

// ------------------------------------------------------------------ people

export type StaffRow = {
  id: string;
  name: string;
  email: string;
  kind: "superadmin" | "staff";
  roleId: string | null;
  roleName: LocalizedText | null;
  twoFactorEnabled: boolean;
  disabled: boolean;
  createdAt: Date;
};

/** Mall staff (not tenants): superadmins first, then by name. */
export async function listStaff(a: Actor): Promise<StaffRow[] | null> {
  if (!canManageStaff(a.access)) return null;
  const rows = await withDbContext(ctx(a), (tx) =>
    tx.user.findMany({
      where: { role: { in: ["superadmin", "staff"] } },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        roleId: true,
        twoFactorEnabled: true,
        disabledAt: true,
        createdAt: true,
        accessRole: { select: { name: true } },
      },
      orderBy: [{ role: "asc" }, { name: "asc" }],
    }),
  );
  return rows.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    kind: u.role === "superadmin" ? "superadmin" : "staff",
    roleId: u.roleId,
    roleName: (u.accessRole?.name as LocalizedText | undefined) ?? null,
    twoFactorEnabled: u.twoFactorEnabled,
    disabled: u.disabledAt !== null,
    createdAt: u.createdAt,
  }));
}

/** The target must be a staff account and not the actor; locked for the change. */
async function lockStaffTarget(tx: Tx, a: Actor, userId: unknown) {
  if (typeof userId !== "string" || !userId || userId === a.userId) return null;
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM users WHERE id = ${userId} AND role = 'staff' FOR UPDATE`;
  if (rows.length === 0) return null;
  return tx.user.findUnique({ where: { id: userId }, select: { id: true, roleId: true, disabledAt: true } });
}

/** Moves a staff member to another role. Their sessions end (DB trigger): they sign in again. */
export async function setStaffRole(a: Actor, userId: unknown, roleId: unknown): Promise<ActionResult> {
  if (!canManageStaff(a.access)) return FORBIDDEN;
  if (typeof roleId !== "string" || !UUID.test(roleId)) return fail({ roleId: "invalid" });
  return withDbContext(ctx(a), async (tx) => {
    const before = await lockStaffTarget(tx, a, userId);
    if (!before) return NOT_FOUND;
    if (!(await tx.role.findUnique({ where: { id: roleId }, select: { id: true } }))) return fail({ roleId: "invalid" });
    if (before.roleId === roleId) return { ok: true, id: before.id } as const;
    const after = await tx.user.update({ where: { id: before.id }, data: { roleId }, select: { id: true, roleId: true } });
    await audit(tx, a, "user.role", "user", before.id, { roleId: before.roleId }, after);
    return { ok: true, id: before.id } as const;
  });
}

/** Takes access away (sessions end at once, sign-in refused) or gives it back. */
export async function setStaffDisabled(a: Actor, userId: unknown, disabled: boolean): Promise<ActionResult> {
  if (!canManageStaff(a.access)) return FORBIDDEN;
  return withDbContext(ctx(a), async (tx) => {
    const before = await lockStaffTarget(tx, a, userId);
    if (!before) return NOT_FOUND;
    if ((before.disabledAt !== null) === disabled) return { ok: true, id: before.id } as const;
    await tx.user.update({ where: { id: before.id }, data: { disabledAt: disabled ? new Date() : null } });
    await audit(tx, a, disabled ? "user.disable" : "user.enable", "user", before.id, { disabled: !disabled }, { disabled });
    return { ok: true, id: before.id } as const;
  });
}
