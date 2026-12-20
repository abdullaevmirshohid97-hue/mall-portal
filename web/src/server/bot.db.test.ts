// Integration tests for the bot's side of the web app (Stage 6) against the
// local Postgres. Run with: npm run test:db
// What they protect:
//   * the service token is required and compared in full (S8, S24);
//   * the bot sees only published stores, like the site;
//   * a cabinet link code works once, for 15 minutes, and only as its owner made it;
//   * a tenant whose account is switched off or removed from the store gets
//     nothing on the next bot request, link or not (S20);
//   * nobody reads or writes another account's link; the functions are not PUBLIC.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { botSearchStores, botStore, botTenant, claimTelegramLink, newTelegramLinkCode, serviceAuthorized, telegramId, telegramLinkOf, unlinkTelegramAccount, unlinkTelegramUser } from "./bot";
import { prisma, withDbContext } from "./db";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 6);
const users = { a: `bt-a-${run}`, b: `bt-b-${run}` };
const tgA = BigInt(7_000_000_000 + Math.floor(Math.random() * 1_000_000));
const tgB = tgA + BigInt(1);
let storeId = "";
const slug = `botshop-${run}`;
const draftSlug = `botdraft-${run}`;

beforeAll(async () => {
  await owner.connect();
  for (const id of Object.values(users)) {
    await owner.query(`INSERT INTO users (id, name, email, role, updated_at) VALUES ($1, $1, $2, 'tenant', now())`, [id, `${id}@test.local`]);
  }
  const { rows } = await owner.query(
    `INSERT INTO stores (slug, name, unit, phone, status, opening_hours, updated_at) VALUES ($1, $2, '214', '+998901112233', 'published', $3, now()) RETURNING id`,
    [slug, { uz: `Botshop ${run}`, ru: `Ботшоп ${run}` }, { daily: { open: "10:00", close: "22:00" } }],
  );
  storeId = rows[0].id;
  await owner.query(`INSERT INTO stores (slug, name, status, updated_at) VALUES ($1, $2, 'draft', now())`, [draftSlug, { uz: `Botdraft ${run}` }]);
  await owner.query(`INSERT INTO store_members (user_id, store_id) VALUES ($1, $2)`, [users.a, storeId]);
});

afterAll(async () => {
  await owner.query("DELETE FROM stores WHERE slug = ANY($1::text[])", [[slug, draftSlug]]);
  await owner.query("DELETE FROM users WHERE id = ANY($1::text[])", [Object.values(users)]);
  await owner.end();
  await prisma.$disconnect();
});

describe("bot: service token and ids", () => {
  it("accepts only the full token, and only a long one", () => {
    const token = "x".repeat(40);
    expect(serviceAuthorized(`Bearer ${token}`, token)).toBe(true);
    expect(serviceAuthorized(`Bearer ${token.slice(1)}`, token)).toBe(false);
    expect(serviceAuthorized(token, token)).toBe(false);
    expect(serviceAuthorized(null, token)).toBe(false);
    expect(serviceAuthorized("Bearer short", "short")).toBe(false); // a short token is never accepted
    expect(serviceAuthorized(`Bearer ${token}`, undefined)).toBe(false);
  });
  it("reads Telegram ids as positive integers", () => {
    expect(telegramId("123456789")).toBe(BigInt(123456789));
    expect(telegramId(7_123_456_789)).toBe(BigInt(7_123_456_789));
    expect(telegramId("0")).toBeNull();
    expect(telegramId("-5")).toBeNull();
    expect(telegramId("12a")).toBeNull();
    expect(telegramId(undefined)).toBeNull();
  });
});

describe("bot: public reads", () => {
  it("finds published stores in any script and hides drafts", async () => {
    const latin = await botSearchStores(`botshop ${run}`);
    expect(latin.stores.map((s) => s.slug)).toEqual([slug]);
    const cyr = await botSearchStores(`ботшоп ${run}`);
    expect(cyr.stores.map((s) => s.slug)).toEqual([slug]);
    expect((await botSearchStores(`botdraft ${run}`)).total).toBe(0);
    const card = await botStore(slug);
    expect(card).toMatchObject({ slug, unit: "214", phone: "+998901112233", hours: { open: "10:00", close: "22:00" }, promotions: 0 });
    expect(await botStore(draftSlug)).toBeNull();
  });
});

describe("bot: tenant link", () => {
  it("a code links once; a removed tenant gets nothing on the next request", async () => {
    expect(await botTenant(tgA)).toEqual({ ok: false, error: "notLinked" });

    const { code } = await newTelegramLinkCode(users.a);
    expect(code).toMatch(/^[A-Za-z0-9_-]{24}$/);
    expect(await claimTelegramLink("not-a-code", tgA)).toBe(false);
    expect(await claimTelegramLink(code, tgA)).toBe(true);
    expect(await claimTelegramLink(code, tgB)).toBe(false); // used up
    expect(await telegramLinkOf(users.a)).not.toBeNull();

    const me = await botTenant(tgA);
    expect(me.ok).toBe(true);
    if (me.ok) {
      expect(me.tenant.store).toMatchObject({ slug, status: "published", unit: "214" });
      expect(me.tenant.promotions).toEqual([]); // canPromote is on by default
    }

    // A newer code replaces the older one; an expired one does not work.
    const first = await newTelegramLinkCode(users.b);
    const second = await newTelegramLinkCode(users.b);
    expect(await claimTelegramLink(first.code, tgB)).toBe(false);
    const old = await newTelegramLinkCode(users.b, new Date(Date.now() - 16 * 60_000));
    expect(await claimTelegramLink(old.code, tgB)).toBe(false);
    expect(second.code).not.toBe(old.code);

    // B is linked but has no store: noAccess.
    const fresh = await newTelegramLinkCode(users.b);
    expect(await claimTelegramLink(fresh.code, tgB)).toBe(true);
    expect(await botTenant(tgB)).toEqual({ ok: false, error: "noAccess" });

    // A's account switched off: the very next request is refused (S20).
    await owner.query("UPDATE users SET disabled_at = now() WHERE id = $1", [users.a]);
    expect(await botTenant(tgA)).toEqual({ ok: false, error: "noAccess" });
    await owner.query("UPDATE users SET disabled_at = NULL WHERE id = $1", [users.a]);
    expect((await botTenant(tgA)).ok).toBe(true);
    // Removed from the store: refused too.
    await owner.query("DELETE FROM store_members WHERE user_id = $1", [users.a]);
    expect(await botTenant(tgA)).toEqual({ ok: false, error: "noAccess" });
    await owner.query("INSERT INTO store_members (user_id, store_id) VALUES ($1, $2)", [users.a, storeId]);

    // Two codes claimed at once by one Telegram user: no error, one link wins.
    const [c1, c2] = [await newTelegramLinkCode(users.a), await newTelegramLinkCode(users.b)];
    const both = await Promise.all([claimTelegramLink(c1.code, tgA), claimTelegramLink(c2.code, tgA)]);
    expect(both).toEqual([true, true]);
    const linked = await owner.query("SELECT count(*)::int AS n FROM telegram_links WHERE telegram_id = $1", [tgA.toString()]);
    expect(linked.rows[0].n).toBe(1);
    const again = await newTelegramLinkCode(users.a);
    expect(await claimTelegramLink(again.code, tgA)).toBe(true);

    // The same Telegram user linking another account moves the link.
    const moved = await newTelegramLinkCode(users.b);
    expect(await claimTelegramLink(moved.code, tgA)).toBe(true);
    expect(await telegramLinkOf(users.a)).toBeNull();

    expect(await unlinkTelegramUser(tgA)).toBe(true);
    expect(await botTenant(tgA)).toEqual({ ok: false, error: "notLinked" });
    await unlinkTelegramAccount(users.b);
    expect(await telegramLinkOf(users.b)).toBeNull();
  });

  it("an account sees only its own link; the app role cannot write links", async () => {
    const { code } = await newTelegramLinkCode(users.a);
    expect(await claimTelegramLink(code, tgA)).toBe(true);
    expect(await withDbContext({ userId: users.b, storeIds: [], isMallStaff: false }, (tx) => tx.telegramLink.count({ where: { userId: users.a } }))).toBe(0);
    expect(await withDbContext({ userId: users.a, storeIds: [], isMallStaff: false }, (tx) => tx.telegramLink.count({ where: { userId: users.a } }))).toBe(1);
    await expect(
      withDbContext({ userId: users.b, storeIds: [], isMallStaff: false }, (tx) => tx.telegramLink.create({ data: { userId: users.b, telegramId: tgB } })),
    ).rejects.toThrow();
    // B cannot plant a code for A.
    await expect(
      withDbContext({ userId: users.b, storeIds: [], isMallStaff: false }, (tx) =>
        tx.telegramLinkCode.create({ data: { userId: users.a, codeHash: "a".repeat(64), expiresAt: new Date(Date.now() + 60_000) } }),
      ),
    ).rejects.toThrow();
    const grants = await owner.query<{ f: string; pub: boolean }>(
      "SELECT p.proname AS f, has_function_privilege('public', p.oid, 'EXECUTE') AS pub FROM pg_proc p WHERE p.proname LIKE 'telegram_%'",
    );
    expect(grants.rows.length).toBe(3);
    expect(grants.rows.every((g) => !g.pub)).toBe(true);
    await unlinkTelegramUser(tgA);
  });
});
