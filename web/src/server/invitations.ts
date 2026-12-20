import "server-only";
// Staff invitations (Stage 4 E3, F32, F48). The superadmin creates a one-time link
// for a name, an email and a role; the person opens it, types a password twice and
// presses a button; the account is created and they sign in (2FA set-up follows,
// it is mandatory on the admin panel).
// Safety: the token is 32 random bytes and only its SHA-256 is stored; opening the
// link changes nothing (the button does); the accept runs under a row lock, so a
// link is used once; the email must not belong to an account yet.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { Prisma } from "@/generated/prisma/client";
import type { FieldErrors, LocalizedText } from "@/lib/catalog";
import { INVITE_TTL_MS, LINK_TOKEN, inviteState, parseInviteInput, parseNewPassword, type InviteState } from "@/lib/invite";
import { canManageStaff } from "@/lib/permissions";
import type { Actor } from "./catalog";
import { withDbContext, withPublicDb } from "./db";

export type { Actor };

type Tx = Parameters<Parameters<typeof withDbContext>[1]>[0];
type Result<T = object> = ({ ok: true } & T) | { ok: false; errors: FieldErrors };

const fail = (errors: FieldErrors) => ({ ok: false as const, errors });
const FORBIDDEN = fail({ _form: "forbidden" });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const staffCtx = (a: Actor) => ({ userId: a.userId, storeIds: [], isMallStaff: true });

/** The stored form of a link token. */
export const hashLinkToken = (token: string) => createHash("sha256").update(token).digest("hex");

async function audit(tx: Tx, actorId: string, action: string, entityId: string, after: unknown) {
  // createMany: a plain INSERT without RETURNING. The accept step runs without a
  // staff context, and RLS lets anyone add to the audit log but not read it back.
  await tx.auditLog.createMany({
    data: {
      actorId,
      actorKind: "staff",
      action,
      entity: "invitation",
      entityId,
      before: Prisma.DbNull,
      after: after === null ? Prisma.DbNull : (JSON.parse(JSON.stringify(after)) as Prisma.InputJsonValue),
    },
  });
}

// ------------------------------------------------------------- superadmin side

/**
 * Creates an invitation and returns the token once: it is never stored or shown again.
 * An expired open invitation for the same email is closed first.
 */
export async function createInvitation(a: Actor, raw: unknown, now = new Date()): Promise<Result<{ id: string; token: string }>> {
  if (!canManageStaff(a.access)) return FORBIDDEN;
  const parsed = parseInviteInput(raw);
  if (!parsed.ok) return fail(parsed.errors);
  const { email, name, roleId } = parsed.value;
  const token = randomBytes(32).toString("base64url");
  try {
    return await withDbContext(staffCtx(a), async (tx) => {
      if (await tx.user.findUnique({ where: { email }, select: { id: true } })) return fail({ email: "emailTaken" });
      if (!(await tx.role.findUnique({ where: { id: roleId }, select: { id: true } }))) return fail({ roleId: "invalid" });
      await tx.invitation.updateMany({
        where: { email, acceptedAt: null, revokedAt: null, expiresAt: { lte: now } },
        data: { revokedAt: now },
      });
      const invite = await tx.invitation.create({
        data: { tokenHash: hashLinkToken(token), email, name, roleId, invitedById: a.userId, expiresAt: new Date(now.getTime() + INVITE_TTL_MS) },
        select: { id: true, email: true, name: true, roleId: true, expiresAt: true },
      });
      await audit(tx, a.userId, "invite.create", invite.id, invite); // never the token
      return { ok: true as const, id: invite.id, token };
    });
  } catch (error) {
    // Another open invitation for this email (partial unique index).
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return fail({ email: "inviteOpen" });
    throw error;
  }
}

export type InvitationRow = {
  id: string;
  email: string;
  name: string;
  roleName: LocalizedText;
  state: InviteState;
  expiresAt: Date;
  createdAt: Date;
};

/** Invitations not used yet (open or expired), newest first. */
export async function listInvitations(a: Actor, now?: Date): Promise<InvitationRow[] | null> {
  if (!canManageStaff(a.access)) return null;
  const rows = await withDbContext(staffCtx(a), (tx) =>
    tx.invitation.findMany({
      where: { acceptedAt: null, revokedAt: null },
      select: { id: true, email: true, name: true, expiresAt: true, acceptedAt: true, revokedAt: true, createdAt: true, role: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
  );
  // The clock is read after the query: with Cache Components, new Date() before any
  // request-time work would be caught as "unstable" during prerendering.
  const at = now ?? new Date();
  return rows.map((r) => ({
    id: r.id,
    email: r.email,
    name: r.name,
    roleName: r.role.name as LocalizedText,
    state: inviteState(r, at),
    expiresAt: r.expiresAt,
    createdAt: r.createdAt,
  }));
}

export async function revokeInvitation(a: Actor, id: unknown, now = new Date()): Promise<Result> {
  if (!canManageStaff(a.access)) return FORBIDDEN;
  if (typeof id !== "string" || !UUID.test(id)) return fail({ _form: "notFound" });
  return withDbContext(staffCtx(a), async (tx) => {
    const { count } = await tx.invitation.updateMany({ where: { id, acceptedAt: null, revokedAt: null }, data: { revokedAt: now } });
    if (count === 0) return fail({ _form: "notFound" });
    await audit(tx, a.userId, "invite.revoke", id, { revokedAt: now });
    return { ok: true as const };
  });
}

// ------------------------------------------------------------- the invited person

export type InvitationView = { state: InviteState; email: string; name: string; roleName: LocalizedText };

/** What the invitation page shows. Null for a token that does not exist (or is malformed). */
export async function viewInvitation(token: unknown, now?: Date): Promise<InvitationView | null> {
  if (typeof token !== "string" || !LINK_TOKEN.test(token)) return null;
  // No session yet: the anonymous context (invitations, roles and users have no RLS row filter).
  const row = await withPublicDb((tx) =>
    tx.invitation.findUnique({
      where: { tokenHash: hashLinkToken(token) },
      select: { email: true, name: true, expiresAt: true, acceptedAt: true, revokedAt: true, role: { select: { name: true } } },
    }),
  );
  if (!row) return null;
  return { state: inviteState(row, now ?? new Date()), email: row.email, name: row.name, roleName: row.role.name as LocalizedText };
}

/**
 * Creates the staff account from an open invitation. One transaction with the
 * invitation row locked: two clicks (or two tabs) cannot create two accounts.
 */
export async function acceptInvitation(token: unknown, first: unknown, second: unknown, now = new Date()): Promise<Result<{ email: string }>> {
  if (typeof token !== "string" || !LINK_TOKEN.test(token)) return fail({ _form: "inviteInvalid" });
  const pw = parseNewPassword(first, second);
  if (!pw.ok) return fail(pw.errors);
  const tokenHash = hashLinkToken(token);
  // Cheap check first: a made-up or used link must not cost a slow password hash
  // (otherwise random tokens become a CPU-burning request). Re-checked under the lock below.
  const early = await withPublicDb((tx) => tx.invitation.findUnique({ where: { tokenHash }, select: { expiresAt: true, acceptedAt: true, revokedAt: true } }));
  if (!early) return fail({ _form: "inviteInvalid" });
  const earlyState = inviteState(early, now);
  if (earlyState !== "open") return fail({ _form: earlyState === "expired" ? "inviteExpired" : "inviteUsed" });
  const credential = await hashPassword(pw.value); // slow on purpose: outside the transaction
  const userId = randomUUID();
  try {
    return await withPublicDb(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM invitations WHERE token_hash = ${tokenHash} FOR UPDATE`;
      if (locked.length === 0) return fail({ _form: "inviteInvalid" });
      const invite = await tx.invitation.findUniqueOrThrow({ where: { id: locked[0].id } });
      const state = inviteState(invite, now);
      if (state !== "open") return fail({ _form: state === "expired" ? "inviteExpired" : "inviteUsed" });
      if (await tx.user.findUnique({ where: { email: invite.email }, select: { id: true } })) return fail({ _form: "inviteUsed" });
      await tx.user.create({
        data: {
          id: userId,
          email: invite.email,
          name: invite.name,
          role: "staff",
          roleId: invite.roleId,
          invitedById: invite.invitedById,
          emailVerified: true,
        },
      });
      await tx.account.create({
        data: { id: randomUUID(), accountId: userId, providerId: "credential", userId, password: credential },
      });
      await tx.invitation.update({ where: { id: invite.id }, data: { acceptedAt: now, acceptedUserId: userId } });
      await audit(tx, userId, "invite.accept", invite.id, { userId, email: invite.email, roleId: invite.roleId });
      return { ok: true as const, email: invite.email };
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return fail({ _form: "inviteUsed" });
    throw error;
  }
}
