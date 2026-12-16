import { describe, expect, it } from "vitest";
import { codeState, discountFor, normalizeCode, parsePromoCodeInput } from "./promo-codes";

const now = new Date("2026-12-16T07:00:00Z");
const form = (over: Record<string, unknown> = {}) => ({ code: "qish20", kind: "percent", value: "20", from: "2026-12-16", to: "2026-12-31", maxUses: "", ...over });

describe("normalizeCode", () => {
  it("upper-cases and drops spaces", () => {
    expect(normalizeCode(" qish 20 ")).toBe("QISH20");
    expect(normalizeCode(null)).toBe("");
  });
});

describe("parsePromoCodeInput", () => {
  it("accepts a percent code without a limit", () => {
    const r = parsePromoCodeInput(form(), now);
    expect(r.ok && r.value).toMatchObject({ code: "QISH20", kind: "percent", value: 20, maxUses: null, promotionId: null });
  });
  it("checks the code format", () => {
    expect(parsePromoCodeInput(form({ code: "A" }), now)).toEqual({ ok: false, errors: { code: "codeFormat" } });
    expect(parsePromoCodeInput(form({ code: "QISH_20" }), now)).toEqual({ ok: false, errors: { code: "codeFormat" } });
    expect(parsePromoCodeInput(form({ code: "-QISH" }), now)).toEqual({ ok: false, errors: { code: "codeFormat" } });
  });
  it("keeps percent 1-90 and amount 1 000-100 000 000", () => {
    expect(parsePromoCodeInput(form({ value: "95" }), now)).toEqual({ ok: false, errors: { value: "percentRange" } });
    expect(parsePromoCodeInput(form({ kind: "amount", value: "500" }), now)).toEqual({ ok: false, errors: { value: "amountRange" } });
    const r = parsePromoCodeInput(form({ kind: "amount", value: "50 000" }), now);
    expect(r.ok && r.value.value).toBe(50000);
  });
  it("reads a use limit", () => {
    const r = parsePromoCodeInput(form({ maxUses: "100" }), now);
    expect(r.ok && r.value.maxUses).toBe(100);
    expect(parsePromoCodeInput(form({ maxUses: "0" }), now)).toEqual({ ok: false, errors: { maxUses: "invalid" } });
  });
  it("refuses dates in the past", () => {
    expect(parsePromoCodeInput(form({ from: "2026-12-01", to: "2026-12-10" }), now)).toEqual({ ok: false, errors: { to: "datePast" } });
  });
});

describe("discountFor", () => {
  it("rounds a percent down and never exceeds the order", () => {
    expect(discountFor("percent", 15, 99_999)).toBe(14_999);
    expect(discountFor("amount", 50_000, 30_000)).toBe(30_000);
  });
});

describe("codeState", () => {
  const c = { active: true, startsAt: new Date("2026-12-15T19:00:00Z"), endsAt: new Date("2026-12-31T19:00:00Z"), uses: 0, maxUses: 2 };
  it("is active, used up, ended, off or not started", () => {
    expect(codeState(c, now)).toBe("active");
    expect(codeState({ ...c, uses: 2 }, now)).toBe("used");
    expect(codeState(c, c.endsAt)).toBe("ended");
    expect(codeState({ ...c, active: false }, now)).toBe("off");
    expect(codeState(c, new Date("2026-12-15T10:00:00Z"))).toBe("scheduled");
  });
});
