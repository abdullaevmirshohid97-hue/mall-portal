// Unit tests for the till rules (Stage 13). They protect the money sums that
// the database checks again (KPI floor, discount), the PIN rules, the month
// edges in Tashkent time and what a messy till input turns into.
import { describe, expect, it } from "vitest";
import { currentMonth, discountFor, kpiFor, monthRange, parseRolePerms, parseStaffInput, parseTillSale, payFor, percentHundredths, pinProblem, refundMethodFor } from "./till";

const V = "0b6f1c1e-6f0d-4f44-9c39-1b8f7d6a9a01";
const S = "7a1d2c3b-1111-4222-8333-944455556666";

describe("PIN", () => {
  it("wants 4–6 digits and refuses easy ones", () => {
    expect(pinProblem("12a4")).toBe("format");
    expect(pinProblem("123")).toBe("format");
    expect(pinProblem("1111")).toBe("weak");
    expect(pinProblem("3456")).toBe("weak");
    expect(pinProblem("9876")).toBe("weak");
    expect(pinProblem("8901")).toBe("weak");
    expect(pinProblem("4071")).toBeNull();
    expect(pinProblem("582613")).toBeNull();
  });
});

describe("money", () => {
  it("percent in hundredths, 0..50 with 2 decimals", () => {
    expect(percentHundredths("2.5")).toBe(250);
    expect(percentHundredths("2,25")).toBe(225);
    expect(percentHundredths("0")).toBe(0);
    expect(percentHundredths("50")).toBe(5000);
    expect(percentHundredths("51")).toBeNull();
    expect(percentHundredths("1.234")).toBeNull();
    expect(percentHundredths("-1")).toBeNull();
  });

  it("KPI and discount round down, like the database check", () => {
    expect(kpiFor(95_000, 250)).toBe(2375);
    expect(kpiFor(99_999, 333)).toBe(3329);
    expect(discountFor(199_999, 5)).toBe(9999);
  });

  it("pay: fixed, KPI or both; the bonus only when the plan is met", () => {
    const s = { payType: "both", baseSalaryUzs: 1_000_000, planUzs: 5_000_000, bonusUzs: 200_000 };
    expect(payFor(s, 5_000_000, 120_000)).toEqual({ baseUzs: 1_000_000, kpiUzs: 120_000, bonusUzs: 200_000, totalUzs: 1_320_000, planMet: true });
    expect(payFor(s, 4_999_999, 120_000).planMet).toBe(false);
    expect(payFor({ ...s, payType: "fixed" }, 0, 50_000).kpiUzs).toBe(0);
    expect(payFor({ ...s, payType: "kpi" }, 0, 50_000).baseUzs).toBe(0);
    expect(payFor({ ...s, payType: "kpi" }, 0, -10).kpiUzs).toBe(0);
    expect(payFor({ ...s, planUzs: null }, 9e9, 0).planMet).toBe(false);
  });

  it("card payments go back through the terminal, cash and QR in cash", () => {
    expect(refundMethodFor("humo")).toBe("terminal");
    expect(refundMethodFor("mastercard")).toBe("terminal");
    expect(refundMethodFor("cash")).toBe("cash");
    expect(refundMethodFor("click_qr")).toBe("cash");
  });
});

describe("months in Tashkent time", () => {
  it("a month starts at 00:00 UTC+5", () => {
    const r = monthRange("2026-12")!;
    expect(r.from.toISOString()).toBe("2026-11-30T19:00:00.000Z");
    expect(r.to.toISOString()).toBe("2026-12-31T19:00:00.000Z");
    expect(monthRange("2026-13")).toBeNull();
    expect(currentMonth(new Date("2026-12-31T19:30:00Z"))).toBe("2027-01");
    expect(currentMonth(new Date("2026-12-31T18:59:00Z"))).toBe("2026-12");
  });
});

describe("input", () => {
  const sale = { staffId: S, pin: "4071", lines: [{ variantId: V, qty: 1 }], discountPct: 0, method: "cash", idemKey: "abcdef12-3456" };

  it("merges the same product, normalizes the phone", () => {
    const r = parseTillSale({ ...sale, lines: [{ variantId: V, qty: 1 }, { variantId: V, qty: 2 }], customerPhone: "90 123 45 67" });
    expect(r).toEqual({ ok: true, value: { ...sale, lines: [{ variantId: V, qty: 3 }], customerPhone: "+998901234567" } });
  });

  it("refuses an empty cart, a bad method, a bad phone, a huge discount", () => {
    expect(parseTillSale({ ...sale, lines: [] })).toMatchObject({ ok: false, errors: { lines: "empty" } });
    expect(parseTillSale({ ...sale, method: "payme" })).toMatchObject({ ok: false, errors: { method: "method" } });
    expect(parseTillSale({ ...sale, customerPhone: "12" })).toMatchObject({ ok: false, errors: { customerPhone: "phone" } });
    expect(parseTillSale({ ...sale, discountPct: 95 }).ok).toBe(false);
    expect(parseTillSale({ ...sale, idemKey: "x" }).ok).toBe(false);
  });

  it("staff: KPI percent and plan checked", () => {
    const base = { name: "Aziz", roleId: S, payType: "both", baseSalaryUzs: "0", kpiPercent: "2.5", planUzs: "", bonusUzs: "0" };
    expect(parseStaffInput(base)).toMatchObject({ ok: true, value: { kpiHundredths: 250, planUzs: null, phone: null } });
    expect(parseStaffInput({ ...base, kpiPercent: "60" })).toMatchObject({ ok: false, errors: { kpiPercent: "invalid" } });
    expect(parseStaffInput({ ...base, planUzs: "-5" })).toMatchObject({ ok: false, errors: { planUzs: "invalid" } });
    expect(parseStaffInput({ ...base, phone: "abc" })).toMatchObject({ ok: false, errors: { phone: "phone" } });
  });

  it("role: no discount right means a 0 limit", () => {
    expect(parseRolePerms({ name: "Stajyor", discountLimitPct: "20", flags: { canSell: "on" } })).toMatchObject({ ok: true, value: { canSell: true, canDiscount: false, discountLimitPct: 0 } });
    expect(parseRolePerms({ name: "", discountLimitPct: "0", flags: {} }).ok).toBe(false);
    expect(parseRolePerms({ name: "X", discountLimitPct: "91", flags: { canDiscount: "on" } }).ok).toBe(false);
  });
});
