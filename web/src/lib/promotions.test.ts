import { describe, expect, it } from "vitest";
import { dayStart, daysLeft, lastDay, parsePromotionInput, promotionPhase, tashkentDay } from "./promotions";

const now = new Date("2026-12-16T07:00:00Z"); // 12:00 in Tashkent
const form = (over: Record<string, unknown> = {}) => ({
  title: { uz: "Qishki chegirma" },
  terms: { uz: "Barcha kurtkalarga 20%" },
  from: "2026-12-16",
  to: "2026-12-31",
  productIds: [],
  ...over,
});

describe("promotion dates (Tashkent days)", () => {
  it("starts at 00:00 Tashkent, which is 19:00 UTC the day before", () => {
    expect(dayStart("2026-12-20")?.toISOString()).toBe("2026-12-19T19:00:00.000Z");
  });
  it("refuses days that do not exist", () => {
    expect(dayStart("2026-02-30")).toBeNull();
    expect(dayStart("20-12-2026")).toBeNull();
  });
  it("reads the Tashkent day of an instant", () => {
    expect(tashkentDay(new Date("2026-12-19T19:30:00Z"))).toBe("2026-12-20");
  });
  it("the end is exclusive: a promotion to the 31st ends at 1 January 00:00", () => {
    const r = parsePromotionInput(form(), now);
    expect(r.ok && r.value.endsAt.toISOString()).toBe("2026-12-31T19:00:00.000Z");
    expect(r.ok && lastDay(r.value.endsAt)).toBe("2026-12-31");
  });
});

describe("parsePromotionInput", () => {
  it("accepts a one-day promotion today", () => {
    expect(parsePromotionInput(form({ to: "2026-12-16" }), now).ok).toBe(true);
  });
  it("needs a Latin title and both dates", () => {
    const r = parsePromotionInput(form({ title: {}, from: "", to: "" }), now);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.errors).toEqual({ "title.uz": "required", from: "required", to: "required" });
  });
  it("refuses an end before the start", () => {
    const r = parsePromotionInput(form({ from: "2026-12-20", to: "2026-12-19" }), now);
    expect(!r.ok && r.errors.to).toBe("dateOrder");
  });
  it("refuses a promotion that is already over", () => {
    const r = parsePromotionInput(form({ from: "2026-12-01", to: "2026-12-15" }), now);
    expect(!r.ok && r.errors.to).toBe("datePast");
  });
  it("refuses more than a year", () => {
    const r = parsePromotionInput(form({ to: "2028-01-01" }), now);
    expect(!r.ok && r.errors.to).toBe("promoTooLong");
  });
  it("drops duplicate products and refuses bad ids", () => {
    const id = "6f1c0d5e-2b7a-4c3e-9a1d-2f3e4a5b6c7d";
    const r = parsePromotionInput(form({ productIds: [id, id] }), now);
    expect(r.ok && r.value.productIds).toEqual([id]);
    expect(parsePromotionInput(form({ productIds: ["x"] }), now).ok).toBe(false);
  });
});

describe("promotionPhase and daysLeft", () => {
  const p = { startsAt: new Date("2026-12-17T19:00:00Z"), endsAt: new Date("2026-12-20T19:00:00Z") };
  it("is scheduled before, active inside, ended after", () => {
    expect(promotionPhase(p, now)).toBe("scheduled");
    expect(promotionPhase(p, new Date("2026-12-18T10:00:00Z"))).toBe("active");
    expect(promotionPhase(p, p.endsAt)).toBe("ended");
  });
  it("counts days left including today", () => {
    expect(daysLeft(p.endsAt, new Date("2026-12-20T07:00:00Z"))).toBe(1);
    expect(daysLeft(p.endsAt, p.endsAt)).toBe(0);
  });
});
