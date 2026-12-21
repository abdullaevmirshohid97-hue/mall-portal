import { describe, expect, it } from "vitest";
import { authorName, averageRating, paidPerLine, parsePolicy, parseReturnRequest, parseReview, refundForLine, returnDeadline, reviewStartsPublished } from "./returns";

const ID = "11111111-1111-4111-8111-111111111111";

describe("paidPerLine", () => {
  // Protects: lines after the discount add up to exactly what the customer paid.
  it("spreads the order discount over the lines without losing a so'm", () => {
    const paid = paidPerLine([{ lineUzs: 100_000 }, { lineUzs: 50_000 }, { lineUzs: 33_333 }], 10_001);
    expect(paid.reduce((s, x) => s + x, 0)).toBe(183_333 - 10_001);
    expect(paid[0]).toBeGreaterThan(paid[1]!);
  });
  it("without a discount every line is its own price", () => {
    expect(paidPerLine([{ lineUzs: 7 }, { lineUzs: 3 }], 0)).toEqual([7, 3]);
  });
});

describe("refundForLine", () => {
  // Protects: returning a line in parts never gives back more than the line cost.
  it("parts add up to the whole line", () => {
    const paid = 100_000;
    const a = refundForLine(paid, 3, 0, 1);
    const b = refundForLine(paid, 3, 1, 1);
    const c = refundForLine(paid, 3, 2, 1);
    expect(a + b + c).toBe(paid);
    expect([a, b, c]).toEqual([33_333, 33_333, 33_334]);
  });
  it("refuses more pieces than were bought", () => {
    expect(refundForLine(1000, 2, 1, 2)).toBe(0);
    expect(refundForLine(1000, 2, 0, 0)).toBe(0);
  });
});

describe("returnDeadline", () => {
  it("adds whole days", () => {
    expect(returnDeadline(new Date("2026-12-01T10:00:00Z"), 10).toISOString()).toBe("2026-12-11T10:00:00.000Z");
  });
});

describe("parseReturnRequest", () => {
  it("keeps lines with a quantity and checks the description", () => {
    const r = parseReturnRequest({ number: "AB12-CD34", reason: "size", description: "Kichik keldi, almashtirmoqchiman", qty: { [ID]: "1", "22222222-2222-4222-8222-222222222222": "0" } });
    expect(r.ok && r.value.lines).toEqual([{ itemId: ID, qty: 1 }]);
    const bad = parseReturnRequest({ number: "AB12-CD34", reason: "x", description: "qisqa", qty: {} });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors).toMatchObject({ reason: "required", description: "tooShort", lines: "noLines" });
  });
});

describe("parsePolicy / parseReview", () => {
  it("days are 0..365", () => {
    expect(parsePolicy({ days: "14", terms: { uz: "Yorlig'i bilan" } })).toEqual({ ok: true, value: { days: 14, terms: { uz: "Yorlig'i bilan" } } });
    expect(parsePolicy({ days: "400", terms: {} }).ok).toBe(false);
  });
  it("a review needs 1..5 stars; empty words become null", () => {
    expect(parseReview({ number: "AB12-CD34", rating: "5", body: "  " })).toEqual({ ok: true, value: { number: "AB12-CD34", rating: 5, body: null } });
    expect(parseReview({ number: "AB12-CD34", rating: "6", body: "" }).ok).toBe(false);
  });
});

describe("small helpers", () => {
  it("shows the first name only", () => {
    expect(authorName("  Aziza   Karimova ")).toBe("Aziza");
  });
  it("stars alone go live, words wait for moderation", () => {
    expect(reviewStartsPublished(null)).toBe(true);
    expect(reviewStartsPublished("Zo'r")).toBe(false);
  });
  it("averages to one decimal", () => {
    expect(averageRating(14, 3)).toBe(4.7);
    expect(averageRating(0, 0)).toBeNull();
  });
});
