// Integration tests for promotions (Stage 4 A; PRD F6) against the local
// Postgres. Run with: npm run test:db
// What they protect:
//   * an ended (or not yet started) promotion never reaches the site (Stage 4 "done" rule);
//   * under review a store cannot put a promotion live by itself, not even past the app;
//   * a store promotion holds only that store's products;
//   * the "promotions" switch (F29) closes the section in the database too;
//   * a review decision needs the version the reviewer saw (a missing one counts as changed).
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Client } from "pg";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BUILTIN_ROLES, SUPERADMIN_ACCESS, accessFor } from "@/lib/permissions";
import { tashkentDay } from "@/lib/promotions";
import { prisma, withDbContext } from "./db";
import {
  approvePromotion,
  countPromotionQueue,
  deleteStorePromotion,
  getLivePromotion,
  hidePromotion,
  listLivePromotions,
  listPromotionQueue,
  listStorePromotions,
  rejectPromotion,
  saveMallPromotion,
  saveStorePromotion,
  setPromotionBanner,
  type PromoActor,
} from "./promotions";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 8);
let media = "";
let storeT = ""; // trusted: review off
let storeR = ""; // under mall review
let storeX = ""; // promotions switched off
let productT = "";
let productR = "";
let t: PromoActor;
let r: PromoActor;
let x: PromoActor;
const users = { t: `pt-${run}`, r: `pr-${run}`, x: `px-${run}`, boss: `pboss-${run}`, editor: `ped-${run}`, analyst: `pan-${run}` };
const boss = { userId: users.boss, access: SUPERADMIN_ACCESS };
const editor = { userId: users.editor, access: accessFor("staff", BUILTIN_ROLES.content_manager) };
const analyst = { userId: users.analyst, access: accessFor("staff", BUILTIN_ROLES.analyst) };

const today = tashkentDay(new Date());
const dayOffset = (n: number) => tashkentDay(new Date(Date.now() + n * 86_400_000));
const form = (title: string, over: Record<string, unknown> = {}) => ({ title: { uz: title }, terms: { uz: "20% chegirma" }, from: today, to: dayOffset(7), productIds: [], ...over });

async function newStore(slug: string, requiresReview: boolean, canPromote = true) {
  const { rows } = await owner.query("INSERT INTO stores (slug, name, status, updated_at) VALUES ($1, $2, 'published', now()) RETURNING id", [slug, { uz: slug }]);
  await owner.query("INSERT INTO store_permissions (store_id, requires_review, can_promote, updated_at) VALUES ($1, $2, $3, now())", [
    rows[0].id,
    requiresReview,
    canPromote,
  ]);
  return rows[0].id as string;
}

async function newProduct(storeId: string, name: string) {
  const { rows } = await owner.query(
    "INSERT INTO products (store_id, name, price_uzs, status, updated_at) VALUES ($1, $2, 100000, 'published', now()) RETURNING id",
    [storeId, { uz: name }],
  );
  return rows[0].id as string;
}

const liveIds = async (storeId?: string) => (await listLivePromotions({ storeId })).map((p) => p.id);
/** The version the review page shows (updatedAt, ISO), as the admin form sends it. */
const seen = async (id: string) => (await listPromotionQueue(editor, 500))?.find((p) => p.id === id)?.updatedAt.toISOString();

beforeAll(async () => {
  await owner.connect();
  // The fixture inserts published products directly: act as mall staff for the guards.
  await owner.query("SELECT set_config('app.is_mall_staff', 'true', false)");
  media = await mkdtemp(path.join(tmpdir(), "poytaxt-promos-"));
  process.env.MEDIA_ROOT = media;
  for (const [key, id] of Object.entries(users)) {
    await owner.query(`INSERT INTO users (id, name, email, role, updated_at) VALUES ($1, $2, $3, 'tenant', now())`, [id, key, `${id}@test.local`]);
  }
  storeT = await newStore(`promo-t-${run}`, false);
  storeR = await newStore(`promo-r-${run}`, true);
  storeX = await newStore(`promo-x-${run}`, false, false);
  productT = await newProduct(storeT, "Kurtka");
  productR = await newProduct(storeR, "Sharf");
  t = { userId: users.t, storeId: storeT, canPromote: true, requiresReview: false };
  r = { userId: users.r, storeId: storeR, canPromote: true, requiresReview: true };
  x = { userId: users.x, storeId: storeX, canPromote: true, requiresReview: false };
});

afterAll(async () => {
  await owner.query("DELETE FROM promotions WHERE created_by_id = ANY($1::text[])", [Object.values(users)]);
  await owner.query("DELETE FROM stores WHERE id = ANY($1::uuid[])", [[storeT, storeR, storeX].filter(Boolean)]);
  await owner.query("DELETE FROM users WHERE id = ANY($1::text[])", [Object.values(users)]);
  await rm(media, { recursive: true, force: true });
  await owner.end();
  await prisma.$disconnect();
});

describe("promotions: store", () => {
  it("a trusted store's promotion is live at once, with its product and an audit row", async () => {
    const res = await saveStorePromotion(t, null, form("Qish", { productIds: [productT] }), "published");
    expect(res).toMatchObject({ ok: true, status: "published" });
    const id = res.ok ? res.id : "";
    expect(await liveIds(storeT)).toContain(id);
    const live = await getLivePromotion(id);
    expect(live?.products.map((p) => p.id)).toEqual([productT]);
    const { rows } = await owner.query("SELECT action FROM audit_log WHERE entity = 'promotion' AND entity_id = $1", [id]);
    expect(rows.map((x) => x.action)).toEqual(["promotion.create"]);
  });

  it("an ended promotion and a future one never reach the site", async () => {
    const res = await saveStorePromotion(t, null, form("Eski"), "published");
    const id = res.ok ? res.id : "";
    // Move it into the past and into the future directly (the form refuses past dates).
    await owner.query("UPDATE promotions SET starts_at = now() - interval '10 days', ends_at = now() - interval '1 second' WHERE id = $1", [id]);
    expect(await liveIds()).not.toContain(id);
    expect(await getLivePromotion(id)).toBeNull();
    // Even a raw query as a visitor does not see it (RLS).
    const raw = await withDbContext({ userId: null, storeIds: [], isMallStaff: false }, (tx) => tx.promotion.count({ where: { id } }));
    expect(raw).toBe(0);
    // The store still sees it in its archive (ASSUMPTION #74).
    expect((await listStorePromotions(t)).map((p) => p.id)).toContain(id);

    await owner.query("UPDATE promotions SET starts_at = now() + interval '1 day', ends_at = now() + interval '3 days' WHERE id = $1", [id]);
    expect(await liveIds()).not.toContain(id);
  });

  it("refuses dates that are already over", async () => {
    const res = await saveStorePromotion(t, null, form("Kech", { from: dayOffset(-5), to: dayOffset(-1) }), "published");
    expect(res).toEqual({ ok: false, errors: { to: "datePast" } });
  });

  it("refuses another store's product", async () => {
    const res = await saveStorePromotion(t, null, form("Begona", { productIds: [productR] }), "published");
    expect(res).toEqual({ ok: false, errors: { productIds: "invalid" } });
  });

  it("the database refuses another store's product too", async () => {
    const res = await saveStorePromotion(t, null, form("Begona2"), "draft");
    const id = res.ok ? res.id : "";
    await expect(
      withDbContext({ userId: t.userId, storeIds: [storeT], isMallStaff: false }, (tx) => tx.promotionProduct.createMany({ data: [{ promotionId: id, productId: productR }] })),
    ).rejects.toThrow();
  });

  it("under review the promotion waits, the mall approves it, then an edit sends it back", async () => {
    const res = await saveStorePromotion(r, null, form("Bahor"), "published");
    expect(res).toMatchObject({ ok: true, status: "pending" });
    const id = res.ok ? res.id : "";
    expect(await liveIds()).not.toContain(id);
    expect((await listPromotionQueue(editor))?.map((p) => p.id)).toContain(id);
    expect(await countPromotionQueue(analyst)).toBe(0); // no moderation right

    expect(await approvePromotion(analyst, id, await seen(id))).toEqual({ ok: false, errors: { _form: "forbidden" } });
    expect(await approvePromotion(editor, id, await seen(id))).toMatchObject({ ok: true, status: "published" });
    expect(await liveIds()).toContain(id);

    // Only the product list changed: stays live.
    expect(await saveStorePromotion(r, id, form("Bahor", { productIds: [productR] }), "published")).toMatchObject({ status: "published" });
    // The title changed: back to the mall.
    expect(await saveStorePromotion(r, id, form("Bahor 2", { productIds: [productR] }), "published")).toMatchObject({ status: "pending" });
    expect(await liveIds()).not.toContain(id);
  });

  it("a decision needs the version the reviewer saw: missing, malformed or old is refused", async () => {
    const res = await saveStorePromotion(r, null, form("Ko'rik"), "published");
    const id = res.ok ? res.id : "";
    const opened = await seen(id);
    expect(await approvePromotion(editor, id, undefined)).toEqual({ ok: false, errors: { _form: "reviewChanged" } });
    expect(await approvePromotion(editor, id, 12345)).toEqual({ ok: false, errors: { _form: "reviewChanged" } });
    expect(await rejectPromotion(editor, id, "Sabab yozildi", undefined)).toEqual({ ok: false, errors: { _form: "reviewChanged" } });
    // The store edits while the reviewer looks: the old version is refused, the new one passes.
    await saveStorePromotion(r, id, form("Ko'rik 2"), "published");
    expect(await approvePromotion(editor, id, opened)).toEqual({ ok: false, errors: { _form: "reviewChanged" } });
    expect(await approvePromotion(editor, id, await seen(id))).toMatchObject({ ok: true, status: "published" });
  });

  it("a store cannot publish past review, not even with its own SQL", async () => {
    const res = await saveStorePromotion(r, null, form("Yashirin"), "draft");
    const id = res.ok ? res.id : "";
    await expect(
      withDbContext({ userId: r.userId, storeIds: [storeR], isMallStaff: false }, (tx) => tx.promotion.update({ where: { id }, data: { status: "published" } })),
    ).rejects.toThrow(/needs mall review/);
  });

  it("the mall sends a promotion back with a reason; the store sees it", async () => {
    const res = await saveStorePromotion(r, null, form("Noto'g'ri"), "published");
    const id = res.ok ? res.id : "";
    expect(await rejectPromotion(editor, id, "", await seen(id))).toEqual({ ok: false, errors: { note: "required" } });
    expect(await rejectPromotion(editor, id, "Shartlarni aniq yozing", await seen(id))).toMatchObject({ ok: true, status: "draft" });
    const mine = (await listStorePromotions(r)).find((p) => p.id === id);
    expect(mine?.reviewNote).toBe("Shartlarni aniq yozing");
    // Sending again clears the note.
    await saveStorePromotion(r, id, form("To'g'ri"), "published");
    expect((await listStorePromotions(r)).find((p) => p.id === id)?.reviewNote).toBeNull();
  });

  it("with the promotions switch off the store can do nothing (app and database)", async () => {
    expect(await saveStorePromotion({ ...x, canPromote: false }, null, form("Yo'q"), "draft")).toEqual({ ok: false, errors: { _form: "forbidden" } });
    // The actor lies about the switch: the database still refuses.
    expect(await saveStorePromotion(x, null, form("Yo'q"), "draft")).toEqual({ ok: false, errors: { _form: "forbidden" } });
  });

  it("a store cannot touch another store's promotion", async () => {
    const res = await saveStorePromotion(t, null, form("Meniki"), "draft");
    const id = res.ok ? res.id : "";
    expect(await saveStorePromotion(r, id, form("Sizniki"), "draft")).toEqual({ ok: false, errors: { _form: "notFound" } });
    expect(await deleteStorePromotion(r, id)).toEqual({ ok: false, errors: { _form: "notFound" } });
    expect(await deleteStorePromotion(t, id)).toEqual({ ok: true, id });
  });
});

describe("promotions: banner", () => {
  it("stores WebP copies; a new banner on a live promotion under review goes back to the mall", async () => {
    const res = await saveStorePromotion(r, null, form("Banner"), "published");
    const id = res.ok ? res.id : "";
    await approvePromotion(editor, id, await seen(id));
    const banner = await sharp({ create: { width: 1600, height: 900, channels: 3, background: "#C8102E" } }).jpeg().toBuffer();
    expect(await setPromotionBanner({ kind: "store", a: r }, id, banner)).toMatchObject({ ok: true, status: "pending" });
    const { rows } = await owner.query("SELECT banner_widths FROM promotions WHERE id = $1", [id]);
    expect(rows[0].banner_widths).toContain(1600);
    const small = await sharp({ create: { width: 800, height: 450, channels: 3, background: "#C8102E" } }).jpeg().toBuffer();
    expect(await setPromotionBanner({ kind: "store", a: r }, id, small)).toEqual({ ok: false, errors: { image: "imageTooSmall" } });
  });
});

describe("promotions: mall campaigns", () => {
  it("staff with catalog edit run a mall-wide campaign with products of several stores", async () => {
    expect(await saveMallPromotion(analyst, null, form("Black Friday"), "published")).toEqual({ ok: false, errors: { _form: "forbidden" } });
    const res = await saveMallPromotion(editor, null, form("Black Friday", { productIds: [productT, productR] }), "published");
    expect(res).toMatchObject({ ok: true, status: "published" });
    const id = res.ok ? res.id : "";
    const live = await listLivePromotions();
    expect(live.find((p) => p.id === id)).toMatchObject({ store: null, productCount: 2 });
  });

  it("a store cannot write a mall campaign", async () => {
    await expect(
      withDbContext({ userId: t.userId, storeIds: [storeT], isMallStaff: false }, (tx) =>
        tx.promotion.createMany({ data: [{ storeId: null, title: { uz: "X" }, startsAt: new Date(), endsAt: new Date(Date.now() + 86_400_000), status: "published" }] }),
      ),
    ).rejects.toThrow();
  });

  it("the mall hides any promotion", async () => {
    const res = await saveStorePromotion(t, null, form("Aldov"), "published");
    const id = res.ok ? res.id : "";
    expect(await hidePromotion(editor, id)).toMatchObject({ ok: true, status: "hidden" });
    expect(await liveIds()).not.toContain(id);
    expect(await hidePromotion(boss, randomUUID())).toEqual({ ok: false, errors: { _form: "notFound" } });
  });

  it("a promotion the mall hid stays hidden: even a trusted store only sends it to review", async () => {
    const res = await saveStorePromotion(t, null, form("Yolg'on"), "published");
    const id = res.ok ? res.id : "";
    await hidePromotion(editor, id);
    // The app sends it to the mall instead of publishing...
    expect(await saveStorePromotion(t, id, form("Yolg'on"), "published")).toMatchObject({ ok: true, status: "pending" });
    expect(await liveIds()).not.toContain(id);
    // ...and the database refuses a direct publish or clearing the flag.
    const store = { userId: t.userId, storeIds: [storeT], isMallStaff: false };
    await expect(withDbContext(store, (tx) => tx.promotion.update({ where: { id }, data: { status: "published" } }))).rejects.toThrow(/needs mall review/);
    await expect(withDbContext(store, (tx) => tx.promotion.update({ where: { id }, data: { hiddenByMall: false } }))).rejects.toThrow(/only the mall/);
    // The mall approves: live again, and the flag is gone.
    expect(await approvePromotion(editor, id, await seen(id))).toMatchObject({ ok: true, status: "published" });
    expect(await liveIds()).toContain(id);
  });

  it("promotions are a section of their own: catalog edit alone does not run mall campaigns", async () => {
    const catalogOnly = { userId: users.editor, access: accessFor("staff", { catalog: "edit", moderation: "none", map: "none", promotions: "view" }) };
    expect(await saveMallPromotion(catalogOnly, null, form("Kampaniya"), "published")).toEqual({ ok: false, errors: { _form: "forbidden" } });
  });
});
