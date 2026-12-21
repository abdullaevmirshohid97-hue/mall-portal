// Integration tests for promo codes (Stage 4 B; PRD F27) against the local
// Postgres. Run with: npm run test:db
// What they protect:
//   * the use limit holds even when many tills redeem at the same time;
//   * a store's code works only in that store; a mall code in every store;
//   * a store without the switch cannot make or use codes (app and database),
//     even when the switch goes off while a till has the page open;
//   * nobody edits the counter or a redemption by hand.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BUILTIN_ROLES, accessFor } from "@/lib/permissions";
import { tashkentDay } from "@/lib/promotions";
import { prisma, withDbContext } from "./db";
import { checkCode, codesForPromotion, createMallCode, createStoreCode, listAllCodes, listStoreCodes, redeemCode, setCodeActive, setStoreCodeActive, type CodeActor } from "./promo-codes";
import { saveStorePromotion } from "./promotions";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 6).toUpperCase();
let storeA = "";
let storeB = "";
let storeOff = "";
let storeLate = "";
let a: CodeActor;
let b: CodeActor;
let off: CodeActor;
const users = { a: `ca-${run}`, b: `cb-${run}`, off: `co-${run}`, editor: `ce-${run}`, analyst: `cn-${run}` };
const editor = { userId: users.editor, access: accessFor("staff", BUILTIN_ROLES.content_manager) };
const analyst = { userId: users.analyst, access: accessFor("staff", BUILTIN_ROLES.analyst) };
const day = (n: number) => tashkentDay(new Date(Date.now() + n * 86_400_000));
const form = (code: string, over: Record<string, unknown> = {}) => ({ code, kind: "percent", value: "20", from: day(0), to: day(7), maxUses: "", ...over });

async function newStore(slug: string, canPromoCode: boolean) {
  const { rows } = await owner.query("INSERT INTO stores (slug, name, status, updated_at) VALUES ($1, $2, 'published', now()) RETURNING id", [slug, { uz: slug }]);
  await owner.query("INSERT INTO store_permissions (store_id, requires_review, can_promo_code, updated_at) VALUES ($1, false, $2, now())", [rows[0].id, canPromoCode]);
  return rows[0].id as string;
}

beforeAll(async () => {
  await owner.connect();
  for (const id of Object.values(users)) {
    await owner.query(`INSERT INTO users (id, name, email, role, updated_at) VALUES ($1, $1, $2, 'tenant', now())`, [id, `${id}@test.local`]);
  }
  storeA = await newStore(`code-a-${run.toLowerCase()}`, true);
  storeB = await newStore(`code-b-${run.toLowerCase()}`, true);
  storeOff = await newStore(`code-o-${run.toLowerCase()}`, false);
  a = { userId: users.a, storeId: storeA, canPromoCode: true };
  b = { userId: users.b, storeId: storeB, canPromoCode: true };
  off = { userId: users.off, storeId: storeOff, canPromoCode: true }; // lies about the switch
});

afterAll(async () => {
  await owner.query("SELECT set_config('app.is_mall_staff', 'true', false)");
  await owner.query("DELETE FROM promo_codes WHERE code LIKE $1", [`%${run}%`]);
  await owner.query("DELETE FROM stores WHERE id = ANY($1::uuid[])", [[storeA, storeB, storeOff, storeLate].filter(Boolean)]);
  await owner.query("DELETE FROM users WHERE id = ANY($1::text[])", [Object.values(users)]);
  await owner.end();
  await prisma.$disconnect();
});

describe("promo codes: store", () => {
  it("creates a code, checks it with the discount and records a use", async () => {
    const res = await createStoreCode(a, form(`qish${run}`));
    expect(res.ok).toBe(true);
    expect(await checkCode(a, ` qish${run.toLowerCase()} `, "250 000")).toMatchObject({ ok: true, code: `QISH${run}`, discountUzs: 50_000, mall: false });
    expect(await redeemCode(a, `QISH${run}`, "250000")).toMatchObject({ ok: true, discountUzs: 50_000 });
    expect((await listStoreCodes(a)).find((c) => c.code === `QISH${run}`)?.uses).toBe(1);
  });

  it("one code text in the whole mall", async () => {
    await createStoreCode(a, form(`dup${run}`));
    expect(await createStoreCode(b, form(`dup${run}`))).toEqual({ ok: false, errors: { code: "codeTaken" } });
  });

  it("a store's code does not work in another store (it does not even exist there)", async () => {
    await createStoreCode(a, form(`own${run}`));
    // RLS hides another store's codes, so the answer is the same as for a wrong code.
    expect(await checkCode(b, `OWN${run}`)).toEqual({ ok: false, error: "codeUnknown" });
    expect(await redeemCode(b, `OWN${run}`)).toEqual({ ok: false, error: "codeUnknown" });
  });

  it("the limit holds when ten tills press at once", async () => {
    await createStoreCode(a, form(`lim${run}`, { maxUses: "3" }));
    const results = await Promise.all(Array.from({ length: 10 }, () => redeemCode(a, `LIM${run}`)));
    expect(results.filter((r) => r.ok)).toHaveLength(3);
    expect((await listStoreCodes(a)).find((c) => c.code === `LIM${run}`)).toMatchObject({ uses: 3, state: "used" });
    expect(await checkCode(a, `LIM${run}`)).toEqual({ ok: false, error: "code_used" });
  });

  it("a switched-off code and an unknown code are refused", async () => {
    const res = await createStoreCode(a, form(`stop${run}`));
    await setStoreCodeActive(a, res.ok ? res.id : "", false);
    expect(await redeemCode(a, `STOP${run}`)).toEqual({ ok: false, error: "code_off" });
    expect(await redeemCode(a, `NONE${run}`)).toEqual({ ok: false, error: "codeUnknown" });
  });

  it("without the switch: refused by the app and by the database", async () => {
    expect(await createStoreCode({ ...off, canPromoCode: false }, form(`no${run}`))).toEqual({ ok: false, errors: { _form: "forbidden" } });
    expect(await createStoreCode(off, form(`no${run}`))).toEqual({ ok: false, errors: { _form: "forbidden" } });
  });

  it("the switch turned off while the till holds the page: the database refuses the use", async () => {
    const late = (storeLate = await newStore(`code-l-${run.toLowerCase()}`, true));
    const till = { userId: users.a, storeId: late, canPromoCode: true }; // loaded before the switch went off
    expect((await createStoreCode(till, form(`late${run}`))).ok).toBe(true);
    await createMallCode(editor, form(`mlate${run}`));
    await owner.query("UPDATE store_permissions SET can_promo_code = false WHERE store_id = $1", [late]);
    expect(await redeemCode(till, `LATE${run}`)).toEqual({ ok: false, error: "forbidden" });
    expect(await redeemCode(till, `MLATE${run}`)).toEqual({ ok: false, error: "forbidden" });
    const { rows } = await owner.query("SELECT count(*)::int AS n FROM promo_redemptions WHERE store_id = $1", [late]);
    expect(rows[0].n).toBe(0);
  });

  it("nobody moves the counter or edits a redemption by hand", async () => {
    await createStoreCode(a, form(`hand${run}`));
    const r = await redeemCode(a, `HAND${run}`, "100000");
    await expect(
      withDbContext({ userId: a.userId, storeIds: [storeA], isMallStaff: false }, (tx) => tx.promoCode.updateMany({ where: { code: `HAND${run}` }, data: { uses: 0 } })),
    ).rejects.toThrow(/uses change only with a redemption/);
    await expect(
      withDbContext({ userId: a.userId, storeIds: [storeA], isMallStaff: false }, (tx) => tx.promoRedemption.updateMany({ where: { id: r.ok ? r.id : "" }, data: { discountUzs: 0 } })),
    ).rejects.toThrow(/is a record/);
    // The redemption flag is an ordinary setting: setting it by hand does not open the counter.
    await expect(
      withDbContext({ userId: a.userId, storeIds: [storeA], isMallStaff: false }, async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.promo_redeeming', 'on', true)`;
        return tx.promoCode.updateMany({ where: { code: `HAND${run}` }, data: { uses: 0 } });
      }),
    ).rejects.toThrow(/uses change only with a redemption/);
  });

  it("links to the store's own promotion and shows on its page", async () => {
    const promo = await saveStorePromotion({ userId: a.userId, storeId: storeA, canPromote: true, requiresReview: false }, null, { title: { uz: "P" }, terms: {}, from: day(0), to: day(3), productIds: [] }, "published");
    const pid = promo.ok ? promo.id : "";
    expect(await createStoreCode(b, form(`lnk${run}`, { promotionId: pid }))).toEqual({ ok: false, errors: { promotionId: "invalid" } });
    expect((await createStoreCode(a, form(`lnk${run}`, { promotionId: pid }))).ok).toBe(true);
    expect((await codesForPromotion(pid)).map((c) => c.code)).toEqual([`LNK${run}`]);
    // The database also refuses another store's promotion (not only the app).
    await owner.query("SELECT set_config('app.is_mall_staff', 'true', false)");
    await expect(
      owner.query("INSERT INTO promo_codes (store_id, promotion_id, code, kind, value, starts_at, ends_at) VALUES ($1, $2, $3, 'percent', 10, now(), now() + interval '1 day')", [storeB, pid, `XLNK${run}`]),
    ).rejects.toThrow(/belongs to someone else/);
  });
});

describe("promo codes: mall", () => {
  it("a mall code works in every store; analysts cannot make one", async () => {
    expect(await createMallCode(analyst, form(`mall${run}`))).toEqual({ ok: false, errors: { _form: "forbidden" } });
    const res = await createMallCode(editor, form(`mall${run}`, { kind: "amount", value: "30000" }));
    expect(res.ok).toBe(true);
    expect(await redeemCode(a, `MALL${run}`, "20000")).toMatchObject({ ok: true, discountUzs: 20_000 });
    expect(await redeemCode(b, `MALL${run}`, "90000")).toMatchObject({ ok: true, discountUzs: 30_000 });
    const all = await listAllCodes(editor);
    expect(all?.find((c) => c.code === `MALL${run}`)).toMatchObject({ uses: 2, discountTotal: 50_000, storeId: null });
  });

  it("the mall switches a store's code off", async () => {
    const res = await createStoreCode(b, form(`leak${run}`));
    expect(await setCodeActive(editor, res.ok ? res.id : "", false)).toMatchObject({ ok: true });
    expect(await redeemCode(b, `LEAK${run}`)).toEqual({ ok: false, error: "code_off" });
  });
});
