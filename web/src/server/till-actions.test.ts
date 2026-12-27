// The limit on wrong customer codes at the till (Codex review of PR #15): a burst
// of parallel requests must not pass it, and honest sales must not use it up.
import { beforeEach, expect, it, vi } from "vitest";

const S = vi.hoisted(() => ({ store: "", tried: 0, answer: (code: string): unknown => ({ ok: code === "good" }) }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: () => {} }));
vi.mock("./tenant", () => ({ getTenant: async () => ({}) }));
vi.mock("./step-up", () => ({ verifyStepUp: async () => "ok" }));
vi.mock("./till", () => ({
  tillActor: () => ({ userId: "u", storeId: S.store, enabled: true }),
  tillSell: async (_a: unknown, input: { customerCode?: string }) => {
    S.tried++;
    // Like the database: the answer comes after every parallel request has started.
    await new Promise((r) => setTimeout(r, 5));
    return S.answer(input.customerCode ?? "");
  },
}));
import { tillSellAction } from "./till-actions";

const wrong = { ok: false, errors: { customerCode: "customerCode" } };
const tooMany = { ok: false, errors: { _form: "tooMany" } };
beforeEach(() => {
  S.store = crypto.randomUUID();
  S.tried = 0;
  S.answer = (code) => (code === "good" ? { ok: true } : wrong);
});

it("50 wrong codes at the same moment: only 20 are tried", async () => {
  const all = await Promise.all(Array.from({ length: 50 }, () => tillSellAction({ customerCode: "bad" })));
  expect(S.tried).toBe(20);
  expect(all.filter((r) => JSON.stringify(r) === JSON.stringify(tooMany))).toHaveLength(30);
  expect(await tillSellAction({ customerCode: "bad" })).toEqual(tooMany);
  // Without a code the till keeps selling.
  S.answer = () => ({ ok: true });
  expect(await tillSellAction({})).toEqual({ ok: true });
});

it("honest sales and other mistakes give their place back", async () => {
  for (let i = 0; i < 30; i++) expect(await tillSellAction({ customerCode: "good" })).toEqual({ ok: true });
  S.answer = () => ({ ok: false, errors: { pin: "badPin" } });
  for (let i = 0; i < 25; i++) await tillSellAction({ customerCode: "x" });
  S.answer = () => ({ ok: true });
  expect(await tillSellAction({ customerCode: "good" })).toEqual({ ok: true });
});

it("an unexpected error keeps the place", async () => {
  S.answer = () => {
    throw new Error("database is away");
  };
  await Promise.allSettled(Array.from({ length: 20 }, () => tillSellAction({ customerCode: "x" })));
  expect(await tillSellAction({ customerCode: "x" })).toEqual(tooMany);
});
