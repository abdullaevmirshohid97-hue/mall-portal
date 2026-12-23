// Staff invitations (Stage 4 E3) against the local Postgres.
// Run with: npm run test:db
import "dotenv/config";
import { BUILTIN_ROLES, SUPERADMIN_ACCESS, accessFor } from "@/lib/permissions";
import { verifyPassword } from "better-auth/crypto";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { acceptInvitation, createInvitation, hashLinkToken, listInvitations, revokeInvitation, viewInvitation, type Actor } from "./invitations";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 8);
const bossId = `inv-boss-${run}`;
const boss: Actor = { userId: bossId, access: SUPERADMIN_ACCESS };
const editor: Actor = { userId: `inv-editor-${run}`, access: accessFor("staff", BUILTIN_ROLES.content_manager) };
const email = (k: string) => `inv-${k}-${run}@test.local`;
const PW = "four words long enough";
let roleId = "";

beforeAll(async () => {
  await owner.connect();
  roleId = (await owner.query(`SELECT id FROM roles WHERE system_key = 'analyst'`)).rows[0].id;
  await owner.query(`INSERT INTO users (id, name, email, role, updated_at) VALUES ($1, 'Boss', $2, 'superadmin', now())`, [bossId, email("boss")]);
});

afterAll(async () => {
  await owner.query(`DELETE FROM invitations WHERE email LIKE $1`, [`%-${run}@test.local`]);
  await owner.query(`DELETE FROM users WHERE email LIKE $1`, [`%-${run}@test.local`]);
  await owner.end();
});

describe("creating invitations", () => {
  it("only the superadmin invites", async () => {
    expect(await createInvitation(editor, { email: email("a"), name: "A", roleId })).toEqual({ ok: false, errors: { _form: "forbidden" } });
    expect(await listInvitations(editor)).toBeNull();
  });

  it("returns the token once and stores only its SHA-256", async () => {
    const res = await createInvitation(boss, { email: email("A").toUpperCase(), name: "Ali", roleId });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    // Hours left, computed in the database (timestamp columns are UTC without a zone).
    const { rows } = await owner.query(
      `SELECT token_hash, email, extract(epoch FROM expires_at - (now() AT TIME ZONE 'UTC')) / 3600 AS hours FROM invitations WHERE id = $1`,
      [res.id],
    );
    expect(rows[0].token_hash).toBe(hashLinkToken(res.token));
    expect(rows[0].token_hash).not.toContain(res.token);
    expect(rows[0].email).toBe(email("a"));
    const hours = Number(rows[0].hours);
    expect(hours).toBeGreaterThan(71.9);
    expect(hours).toBeLessThan(72.01); // the app and database clocks may differ by a moment
    // The audit row never carries the token.
    const audit = await owner.query(`SELECT after::text AS after FROM audit_log WHERE entity_id = $1`, [res.id]);
    expect(audit.rows[0].after).not.toContain(res.token);
  });

  it("refuses a second open invitation, an existing account and an unknown role", async () => {
    expect(await createInvitation(boss, { email: email("a"), name: "Ali", roleId })).toEqual({ ok: false, errors: { email: "inviteOpen" } });
    expect(await createInvitation(boss, { email: email("boss"), name: "B", roleId })).toEqual({ ok: false, errors: { email: "emailTaken" } });
    expect(await createInvitation(boss, { email: email("c"), name: "C", roleId: randomUUID() })).toEqual({ ok: false, errors: { roleId: "invalid" } });
  });

  it("an expired invitation is closed when a new one is made for the same email", async () => {
    const past = new Date(Date.now() - 80 * 3_600_000);
    const old = await createInvitation(boss, { email: email("e"), name: "E", roleId }, past);
    expect(old.ok).toBe(true);
    const fresh = await createInvitation(boss, { email: email("e"), name: "E", roleId });
    expect(fresh.ok).toBe(true);
    if (!old.ok) return;
    expect((await viewInvitation(old.token))?.state).toBe("revoked");
  });
});

describe("accepting invitations", () => {
  it("opening the link changes nothing; the button creates a staff account with the role", async () => {
    const res = await createInvitation(boss, { email: email("b"), name: "Bobur", roleId });
    if (!res.ok) throw new Error("create failed");
    expect(await viewInvitation(res.token)).toMatchObject({ state: "open", email: email("b"), name: "Bobur" });
    expect((await owner.query(`SELECT 1 FROM users WHERE email = $1`, [email("b")])).rowCount).toBe(0);

    expect(await acceptInvitation(res.token, "short", "short")).toEqual({ ok: false, errors: { password: "short" } });
    expect(await acceptInvitation(res.token, PW, PW + "!")).toEqual({ ok: false, errors: { confirm: "mismatch" } });
    expect(await acceptInvitation(res.token, PW, PW)).toEqual({ ok: true, email: email("b") });

    const user = await owner.query(`SELECT id, role, role_id, invited_by_id FROM users WHERE email = $1`, [email("b")]);
    expect(user.rows[0]).toMatchObject({ role: "staff", role_id: roleId, invited_by_id: bossId });
    const account = await owner.query(`SELECT password FROM accounts WHERE user_id = $1 AND provider_id = 'credential'`, [user.rows[0].id]);
    expect(await verifyPassword({ hash: account.rows[0].password, password: PW })).toBe(true);
    expect((await viewInvitation(res.token))?.state).toBe("accepted");
  });

  it("a link works once, even when two clicks race", async () => {
    const res = await createInvitation(boss, { email: email("r"), name: "R", roleId });
    if (!res.ok) throw new Error("create failed");
    const results = await Promise.all([acceptInvitation(res.token, PW, PW), acceptInvitation(res.token, PW, PW)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toEqual({ ok: false, errors: { _form: "inviteUsed" } });
    expect((await owner.query(`SELECT 1 FROM users WHERE email = $1`, [email("r")])).rowCount).toBe(1);
  });

  it("refuses expired, revoked, unknown and malformed links", async () => {
    const past = new Date(Date.now() - 80 * 3_600_000);
    const expired = await createInvitation(boss, { email: email("x"), name: "X", roleId }, past);
    const revoked = await createInvitation(boss, { email: email("v"), name: "V", roleId });
    if (!expired.ok || !revoked.ok) throw new Error("create failed");
    expect(await revokeInvitation(boss, revoked.id)).toEqual({ ok: true });
    expect(await revokeInvitation(boss, revoked.id)).toEqual({ ok: false, errors: { _form: "notFound" } });

    expect(await acceptInvitation(expired.token, PW, PW)).toEqual({ ok: false, errors: { _form: "inviteExpired" } });
    expect(await acceptInvitation(revoked.token, PW, PW)).toEqual({ ok: false, errors: { _form: "inviteUsed" } });
    expect(await acceptInvitation("A".repeat(43), PW, PW)).toEqual({ ok: false, errors: { _form: "inviteInvalid" } });
    expect(await acceptInvitation("../../etc", PW, PW)).toEqual({ ok: false, errors: { _form: "inviteInvalid" } });
    expect(await viewInvitation("A".repeat(43))).toBeNull();
    expect((await owner.query(`SELECT 1 FROM users WHERE email = ANY($1)`, [[email("x"), email("v")]])).rowCount).toBe(0);
  });

  it("lists open and expired invitations for the superadmin", async () => {
    const list = await listInvitations(boss);
    const mine = list?.filter((i) => i.email.endsWith(`-${run}@test.local`)) ?? [];
    expect(mine.map((i) => [i.email, i.state]).sort()).toEqual(
      [
        [email("a"), "open"],
        [email("e"), "open"],
        [email("x"), "expired"],
      ].sort(),
    );
  });
});
