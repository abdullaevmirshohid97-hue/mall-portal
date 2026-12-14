import { describe, expect, it } from "vitest";
import { contentChanged, nextStatus, parseReviewNote } from "./moderation";

const base = { name: { uz: "Jinsi", ru: "Джинсы" }, description: {}, categoryId: null, mxik: null };

describe("contentChanged", () => {
  it("ignores key order and empty strings", () => {
    expect(contentChanged(base, { ...base, name: { ru: "Джинсы", uz: "Jinsi", cy: "" } })).toBe(false);
  });
  it("sees a new name, description, category or MXIK", () => {
    expect(contentChanged(base, { ...base, name: { uz: "Jinsi shim", ru: "Джинсы" } })).toBe(true);
    expect(contentChanged(base, { ...base, description: { uz: "Paxta" } })).toBe(true);
    expect(contentChanged(base, { ...base, categoryId: "c1" })).toBe(true);
    expect(contentChanged(base, { ...base, mxik: "12345678901234567" })).toBe(true);
  });
});

describe("nextStatus (F9)", () => {
  it("draft and hidden apply at once, even under review", () => {
    expect(nextStatus({ requested: "hidden", before: "published", requiresReview: true, changed: true })).toBe("hidden");
    expect(nextStatus({ requested: "draft", before: "pending", requiresReview: true, changed: false })).toBe("draft");
  });
  it("publishing a new or changed product waits for review", () => {
    expect(nextStatus({ requested: "published", before: "draft", requiresReview: true, changed: false })).toBe("pending");
    expect(nextStatus({ requested: "published", before: "published", requiresReview: true, changed: true })).toBe("pending");
    expect(nextStatus({ requested: "published", before: "pending", requiresReview: true, changed: false })).toBe("pending");
  });
  it("a live product stays live when only price or stock changed", () => {
    expect(nextStatus({ requested: "published", before: "published", requiresReview: true, changed: false })).toBe("published");
  });
  it("a trusted store (review off) publishes at once", () => {
    expect(nextStatus({ requested: "published", before: "draft", requiresReview: false, changed: true })).toBe("published");
  });
});

describe("parseReviewNote", () => {
  it("needs a reason of 3–500 characters", () => {
    expect(parseReviewNote("  ")).toEqual({ ok: false, error: "required" });
    expect(parseReviewNote(["x"])).toEqual({ ok: false, error: "required" });
    expect(parseReviewNote("x".repeat(501))).toEqual({ ok: false, error: "tooLong" });
    expect(parseReviewNote("  Rasm   xira ")).toEqual({ ok: true, note: "Rasm xira" });
  });
});
