// Stock rules (Stage 9, F40). What these tests protect: the level never goes
// negative or reserves more than is on hand, a visitor sees only in/low/out,
// and the forms refuse bad quantities, barcodes and missing reasons.
import { describe, expect, it } from "vitest";
import { availabilityOf, barcodeValid, canApply, effectOf, normalizeCode, parseAdjust, parseCount, parseReceipt, parseVariantInput, variantLabel, parseSerials } from "./stock";

const V = "11111111-1111-4111-8111-111111111111";

describe("levels", () => {
  it("each kind moves on-hand and reserved like the database trigger", () => {
    expect(effectOf("receipt", 5)).toEqual({ onHand: 5, reserved: 0 });
    expect(effectOf("sale", -2)).toEqual({ onHand: -2, reserved: 0 });
    expect(effectOf("reserve", 2)).toEqual({ onHand: 0, reserved: 2 });
    expect(effectOf("release", 2)).toEqual({ onHand: 0, reserved: -2 });
    expect(effectOf("fulfil", 2)).toEqual({ onHand: -2, reserved: -2 });
  });
  it("never below zero, never more reserved than on hand", () => {
    expect(canApply({ onHand: 1, reserved: 0 }, "sale", -1)).toBe(true);
    expect(canApply({ onHand: 1, reserved: 0 }, "sale", -2)).toBe(false);
    expect(canApply({ onHand: 1, reserved: 1 }, "sale", -1)).toBe(false); // the last one is promised to an order
    expect(canApply({ onHand: 2, reserved: 1 }, "reserve", 2)).toBe(false);
    expect(canApply({ onHand: 2, reserved: 1 }, "fulfil", 1)).toBe(true);
    expect(canApply({ onHand: 2, reserved: 0 }, "release", 1)).toBe(false);
  });
  it("visitors see in / low / out, never the number", () => {
    expect(availabilityOf(10, 0, 2)).toBe("in");
    expect(availabilityOf(3, 1, 2)).toBe("low");
    expect(availabilityOf(2, 2, 2)).toBe("out");
  });
});

describe("forms", () => {
  it("receipt: positive quantity up to 100 000, no future date", () => {
    expect(parseReceipt({ variantId: V, qty: "12", batchNo: "P-1", unitCost: "45 000", receivedOn: "2026-12-20" }, "2026-12-21")).toEqual({
      ok: true,
      value: { variantId: V, qty: 12, batchNo: "P-1", unitCostUzs: 45000, receivedOn: "2026-12-20" },
    });
    const bad = parseReceipt({ variantId: "x", qty: "0", receivedOn: "2027-01-01" }, "2026-12-21");
    expect(bad.ok ? null : bad.errors).toEqual({ variantId: "required", qty: "qty", receivedOn: "date" });
  });
  it("count and adjust need a reason; adjust cannot be zero", () => {
    expect(parseCount({ variantId: V, counted: "0", reason: "reviziya" }).ok).toBe(true);
    expect(parseCount({ variantId: V, counted: "3", reason: "" }).ok).toBe(false);
    expect(parseAdjust({ variantId: V, qty: "-2", reason: "singan" })).toEqual({ ok: true, value: { variantId: V, qty: -2, reason: "singan" } });
    const zero = parseAdjust({ variantId: V, qty: "0", reason: "x" });
    expect(zero.ok ? null : zero.errors).toEqual({ qty: "qtyNonZero", reason: "reasonRequired" });
  });
  it("variant: SKU and barcode formats, EAN check digit", () => {
    expect(barcodeValid("4006381333931")).toBe(true);
    expect(barcodeValid("4006381333932")).toBe(false);
    expect(barcodeValid("ABC123")).toBe(true);
    const r = parseVariantInput({ size: "M", color: "qora", sku: "KR-01", barcode: "4006381333931", price: "", lowStockAt: "3" });
    expect(r).toEqual({ ok: true, value: { size: "M", color: "qora", sku: "KR-01", barcode: "4006381333931", priceUzs: null, lowStockAt: 3 } });
    const bad = parseVariantInput({ sku: "bad sku!", barcode: "12", price: "-5" });
    expect(bad.ok ? null : bad.errors).toEqual({ sku: "skuFormat", barcode: "barcodeFormat", price: "price" });
  });
  it("labels and scanned codes", () => {
    expect(variantLabel({ isDefault: false, size: "M", color: "qora", sku: null })).toBe("M · qora");
    expect(variantLabel({ isDefault: true, size: null, color: null, sku: null })).toBe("");
    expect(normalizeCode(" 4006 3813 33931 ")).toBe("4006381333931");
    expect(normalizeCode("<script>")).toBeNull();
  });
});

describe("serial numbers (F40)", () => {
  it("reads one per line or separated, upper-cased", () => {
    expect(parseSerials(" 1132ab\n1133AB, x-9/1 ", 5)).toEqual(["1132AB", "1133AB", "X-9/1"]);
    expect(parseSerials("", 5)).toEqual([]);
    expect(parseSerials(undefined, 5)).toEqual([]);
  });
  it("refuses repeats (also in another case), bad ones and too many", () => {
    expect(parseSerials("A100 a100", 5)).toBeNull();
    expect(parseSerials("ab", 5)).toBeNull();
    expect(parseSerials("Ўзб123", 5)).toBeNull();
    expect(parseSerials("A100 A101", 1)).toBeNull();
  });
});
