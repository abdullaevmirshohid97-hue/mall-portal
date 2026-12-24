// Integration tests for promo messages (1.4.0; F33, S30) against the local
// Postgres. Run with: npm run test:db
// What they protect:
//   * only subscribed customers of that store get its message;
//   * nothing is queued before the mall approves, and nobody can approve twice;
//   * the monthly SMS number is never passed, the bot channel is free;
//   * one message per person, daytime only, not after unsubscribing;
//   * the unsubscribe link belongs to one person and cannot be made up.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const sms: { to: string; text: string }[] = [];
/** Set by a test: the provider answers this to everything. */
let provider: "unavailable" | "refused" | null = null;
vi.mock("./sms", () => ({
  sendSms: async (to: string, text: string) => {
    sms.push({ to, text });
    return provider ?? (text.includes("FAIL") ? "unknown" : "sent");
  },
}));

import { SUPERADMIN_ACCESS, type Access } from "@/lib/permissions";
import { botOutbox, createCampaign, smsParts, decideCampaign, parseBody, readUnsubscribeToken, runCampaignSms, sendingOpen, setPromoSubscribed, storeCampaigns, unsubscribeToken, type CampaignActor } from "./campaigns";
import { claimCustomerTelegram, newCustomerTelegramCode } from "./customer-rights";
import { prisma, withDbContext } from "./db";
import { dropTestStore } from "./test-cleanup";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 6);
const A = randomUUID();
const B = randomUUID();
const user = `cm-${run}`;
const actor: CampaignActor = { userId: user, storeId: A, enabled: true };
const boss = { userId: user, access: SUPERADMIN_ACCESS };
const DAY = new Date("2026-12-24T07:00:00Z"); // 12:00 in Tashkent
const NIGHT = new Date("2026-12-24T18:00:00Z"); // 23:00
const people: { id: string; phone: string }[] = [];

/** A customer with a cancelled order in the store. */
async function customer(store: string, subscribed: boolean) {
  const phone = `+99895${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`;
  const id = (await owner.query("INSERT INTO customers (phone, consent_at) VALUES ($1, now()) RETURNING id", [phone])).rows[0].id as string;
  await owner.query(
    `INSERT INTO orders (number, store_id, customer_id, status, pay_mode, contact_name, contact_phone, subtotal_uzs, total_uzs, reserved_until)
     VALUES ($1, $2, $3, 'new', 'on_pickup', 'Ism', $4, 1000, 1000, now() + interval '1 day')`,
    [`${randomUUID().slice(0, 4).toUpperCase()}-${randomUUID().slice(0, 4).toUpperCase()}`, store, id, phone],
  );
  if (subscribed) await setPromoSubscribed(id, true);
  people.push({ id, phone });
  return { id, phone };
}
async function approved(body: string, days = 2) {
  // Days later: one message a day.
  const c = await createCampaign(actor, body, new Date(Date.now() + days * 86_400_000));
  if (!c.ok) throw new Error(JSON.stringify(c));
  const d = await decideCampaign(boss, c.id, true, "");
  return { id: c.id!, d };
}

beforeAll(async () => {
  await owner.connect();
  await owner.query("INSERT INTO users (id, name, email, role, updated_at) VALUES ($1, $1, $2, 'tenant', now())", [user, `${user}@test.local`]);
  for (const s of [A, B]) {
    await owner.query("INSERT INTO stores (id, slug, name, status, updated_at) VALUES ($1, $2, $3, 'published', now())", [s, `cm-${s.slice(0, 8)}`, { uz: `Do'kon ${run}` }]);
    await owner.query("INSERT INTO store_permissions (store_id, promo_sms_monthly, can_view_sales, updated_at) VALUES ($1, 2, true, now())", [s]);
  }
});
beforeEach(() => {
  sms.length = 0;
});
afterAll(async () => {
  for (const s of [A, B]) await dropTestStore(owner, s);
  await owner.query("DELETE FROM customers WHERE id = ANY ($1)", [people.map((p) => p.id)]);
  await owner.query("DELETE FROM users WHERE id = $1", [user]);
  await owner.end();
  await prisma.$disconnect();
});

describe("the text", () => {
  it("is short plain text without links", () => {
    expect(parseBody("  Qishki   chegirma\n20% ")).toEqual({ ok: true, body: "Qishki chegirma 20%" });
    expect(parseBody("qisqa")).toEqual({ ok: false, error: "short" });
    expect(parseBody("a".repeat(201))).toEqual({ ok: false, error: "tooLong" });
    for (const s of ["Kiring https://x.example/a", "Bizda t.me/kanal bor", "Buyurtma: yolgon-sayt.uz da"]) expect(parseBody(s)).toEqual({ ok: false, error: "noLinks" });
    expect(parseBody("Ko'ylaklar 120.000 so'mdan, 24.12 gacha").ok).toBe(true);
  });
  it("counts the paid parts of an SMS", () => {
    expect([smsParts("a".repeat(160)), smsParts("a".repeat(161)), smsParts("a".repeat(307)), smsParts("ж".repeat(70)), smsParts("ж".repeat(71)), smsParts("Do'kon: 20% [aksiya]")]).toEqual([1, 2, 3, 1, 2, 1]);
  });
  it("goes out only in the daytime", () => {
    expect(sendingOpen(DAY)).toBe(true);
    expect(sendingOpen(NIGHT)).toBe(false);
    expect(sendingOpen(new Date("2026-12-24T03:59:00Z"))).toBe(false); // 08:59
    expect(sendingOpen(new Date("2026-12-24T04:00:00Z"))).toBe(true); // 09:00
  });
});

describe("a store's message", () => {
  it("waits for the mall, then reaches only its own subscribers, up to the SMS number", async () => {
    const mine = [await customer(A, true), await customer(A, true), await customer(A, true)];
    await customer(A, false);
    const other = await customer(B, true);
    const linked = mine[0];
    const tg = BigInt(Math.floor(Math.random() * 1e12) + 1);
    expect(await claimCustomerTelegram(await newCustomerTelegramCode({ ...linked, name: null }), tg)).toBe(true);
    vi.stubEnv("TELEGRAM_BOT_USERNAME", "PoytaxtTestBot");

    const c = await createCampaign(actor, "Qishki chegirma 20 foiz, 31-dekabrgacha");
    const id = c.ok ? c.id! : "";
    expect(await createCampaign(actor, "Yana bitta xabar shu kuni")).toEqual({ ok: false, errors: { _form: "oncePerDay" } });
    expect(await runCampaignSms(10, DAY, [id])).toEqual({ sent: 0, failed: 0 });
    const analyst = { userId: user, access: { ...SUPERADMIN_ACCESS, superadmin: false, sections: {} } as unknown as Access };
    expect((await decideCampaign(analyst, id, true, "")).ok).toBe(false);
    // Three subscribers: one by the bot, two by SMS (the store's number is 2).
    expect(await decideCampaign(boss, id, true, "")).toEqual({ ok: true, id, recipients: 3 });
    expect(await decideCampaign(boss, id, true, "")).toEqual({ ok: false, errors: { _form: "decided" } });
    expect(await storeCampaigns(actor)).toMatchObject({ audience: 3, smsUsed: 2, smsMonthly: 2 });

    expect(await runCampaignSms(10, NIGHT, [id])).toEqual({ sent: 0, failed: 0 });
    // One leaves between the approval and the sending.
    await setPromoSubscribed(mine[1].id, false);
    expect(await runCampaignSms(10, DAY, [id])).toEqual({ sent: 1, failed: 0 });
    expect(sms.map((m) => m.to)).toEqual([mine[2].phone]);
    expect(sms[0].text).toMatch(new RegExp(`^Do'kon ${run}: Qishki chegirma`));
    expect(readUnsubscribeToken(sms[0].text.split("/uz/u/")[1])).toBe(mine[2].id);
    expect(await runCampaignSms(10, DAY, [id])).toEqual({ sent: 0, failed: 0 });

    const out = await botOutbox([], DAY, [id]);
    expect(out).toMatchObject([{ tg: tg.toString() }]);
    expect(await botOutbox([{ id: out[0].id, ok: true }], DAY, [id])).toEqual([]);
    const states = await owner.query("SELECT status, count(*)::int AS n FROM campaign_messages WHERE campaign_id = $1 GROUP BY 1 ORDER BY 1", [id]);
    expect(states.rows).toEqual([{ status: "sent", n: 2 }, { status: "skipped", n: 1 }]);
    expect((await owner.query("SELECT 1 FROM campaign_messages WHERE customer_id = $1", [other.id])).rowCount).toBe(0);
  });

  it("a provider that does not work uses up nothing; a refused message is not paid (review M1)", async () => {
    vi.stubEnv("TELEGRAM_BOT_USERNAME", "");
    await owner.query("UPDATE store_permissions SET promo_sms_monthly = 100 WHERE store_id = $1", [A]);
    const x = await approved("Provayder ishlamayotgan kun");
    const count = async (status: string) => (await owner.query("SELECT count(*)::int AS n FROM campaign_messages WHERE campaign_id = $1 AND status = $2", [x.id, status])).rows[0].n;
    const all = await count("queued");
    expect(all).toBeGreaterThan(1);
    const used = (await storeCampaigns(actor)).smsUsed;
    try {
      provider = "unavailable";
      expect(await runCampaignSms(10, DAY, [x.id])).toEqual({ sent: 0, failed: 0 });
      expect(sms).toHaveLength(1); // one try, then the run stops
      expect(await count("queued")).toBe(all);
      provider = "refused";
      await runCampaignSms(10, DAY, [x.id]);
      expect(await count("refused")).toBe(all);
      expect((await storeCampaigns(actor)).smsUsed).toBeLessThan(used);
    } finally {
      provider = null;
      await owner.query("UPDATE store_permissions SET promo_sms_monthly = 2 WHERE store_id = $1", [A]);
    }
  });

  it("a store that lost its rights sends nothing, approved or queued (review L9)", async () => {
    await owner.query("UPDATE store_permissions SET promo_sms_monthly = 100 WHERE store_id = $1", [A]);
    const x = await approved("Ruxsat olib qo'yilgan do'kon", 4);
    const next = await createCampaign(actor, "Keyingi xabar ham tayyor", new Date(Date.now() + 9 * 86_400_000));
    await owner.query("UPDATE store_permissions SET can_promote = false WHERE store_id = $1", [A]);
    try {
      expect(await runCampaignSms(10, DAY, [x.id])).toEqual({ sent: 0, failed: 0 });
      expect((await owner.query("SELECT DISTINCT status FROM campaign_messages WHERE campaign_id = $1", [x.id])).rows).toEqual([{ status: "skipped" }]);
      expect(await decideCampaign(boss, next.ok ? next.id : "", true, "")).toEqual({ ok: false, errors: { _form: "storeOff" } });
    } finally {
      await owner.query("UPDATE store_permissions SET can_promote = true, promo_sms_monthly = 2 WHERE store_id = $1", [A]);
    }
  });

  it("the month's number holds over several messages; a failed SMS is not tried again", async () => {
    vi.stubEnv("TELEGRAM_BOT_USERNAME", "");
    // One of the two SMS of this month was skipped above, so one is left.
    const next = await approved("Bahorgi kolleksiya FAIL keldi");
    expect(next.d).toMatchObject({ ok: true, recipients: 1 });
    expect((await owner.query("SELECT over_limit FROM campaigns WHERE id = $1", [next.id])).rows[0].over_limit).toBe(1);
    expect(await runCampaignSms(10, DAY, [next.id])).toEqual({ sent: 0, failed: 1 });
    expect(await runCampaignSms(10, DAY, [next.id])).toEqual({ sent: 0, failed: 0 });
  });

  it("the database keeps a store from approving, queueing or reading who got it", async () => {
    const store = { userId: user, storeIds: [A], isMallStaff: false };
    const c = (await owner.query("INSERT INTO campaigns (store_id, body) VALUES ($1, 'Tasdiq kutayotgan matn') RETURNING id", [A])).rows[0].id as string;
    await expect(withDbContext(store, (tx) => tx.$queryRaw`SELECT campaign_approve(${c}::uuid, false, 1)`)).rejects.toThrow(/only the mall/);
    expect((await withDbContext(store, (tx) => tx.campaign.updateMany({ where: { id: c }, data: { status: "approved" } }))).count).toBe(0);
    expect(await withDbContext(store, (tx) => tx.campaignMessage.count())).toBe(0);
    await expect(withDbContext(store, (tx) => tx.$queryRaw`SELECT * FROM campaign_counts(${B}::uuid)`)).rejects.toThrow(/not your store/);
    await expect(withDbContext({ ...store, storeIds: [B] }, (tx) => tx.campaign.create({ data: { storeId: A, body: "Boshqa do'kon nomidan" } }))).rejects.toThrow();
    expect(await decideCampaign(boss, c, false, "")).toEqual({ ok: false, errors: { note: "reasonRequired" } });
    expect((await decideCampaign(boss, c, false, "Narx ko'rsatilmagan")).ok).toBe(true);
  });
});

it("an unsubscribe link cannot be made up or changed", () => {
  const id = randomUUID();
  const token = unsubscribeToken(id);
  expect(token).toHaveLength(34);
  expect(readUnsubscribeToken(token)).toBe(id);
  expect(readUnsubscribeToken((token[0] === "A" ? "B" : "A") + token.slice(1))).toBeNull();
  expect(readUnsubscribeToken(token.slice(0, -4) + "AAAA")).toBeNull();
  expect(readUnsubscribeToken("")).toBeNull();
});
