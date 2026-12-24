// Order and sign-in rules (Stage 10). What these tests protect: phone numbers
// are read one way, the cart cannot be inflated, prices come from the server's
// rules, the pickup code is stable and secret-bound, statuses only move forward.
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { canMove, formatPhone, normalizePhone, orderNumber, otpHash, parseCart, parseCheckout, pickupCode, unitPrice, nextStep, parseOrderSteps } from "./orders";

const V1 = "11111111-1111-4111-8111-111111111111";
const V2 = "22222222-2222-4222-8222-222222222222";

describe("phones and codes", () => {
  it("reads Uzbek mobile numbers in the usual spellings", () => {
    for (const raw of ["90 123-45-67", "+998 90 123 45 67", "998901234567", "(90) 123 45 67"]) expect(normalizePhone(raw)).toBe("+998901234567");
    expect(normalizePhone("+7 900 123 45 67")).toBeNull();
    expect(normalizePhone("12345")).toBeNull();
    expect(formatPhone("+998901234567")).toBe("+998 90 123 45 67");
  });
  it("hashes a code with its phone; the pickup code is 6 digits, stable and secret-bound", () => {
    expect(otpHash("s", "+998901234567", "123456")).not.toBe(otpHash("s", "+998901234568", "123456"));
    const id = "33333333-3333-4333-8333-333333333333";
    expect(pickupCode("s", id)).toMatch(/^\d{6}$/);
    expect(pickupCode("s", id)).toBe(pickupCode("s", id));
    expect(pickupCode("other", id)).not.toBe(pickupCode("s", id));
  });
  it("order numbers look like 7K3Q-9XA2 without I, L, O, U", () => {
    for (let i = 0; i < 50; i++) expect(orderNumber(randomBytes(8))).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/);
  });
});

describe("cart and prices", () => {
  it("merges duplicates and refuses bad lines", () => {
    expect(parseCart([{ variantId: V1, qty: 2 }, { variantId: V1, qty: 3 }, { variantId: V2, qty: 1 }])).toEqual([
      { variantId: V1, qty: 5 },
      { variantId: V2, qty: 1 },
    ]);
    expect(parseCart([{ variantId: V1, qty: 0 }])).toBeNull();
    expect(parseCart([{ variantId: V1, qty: 21 }])).toBeNull();
    expect(parseCart([{ variantId: "x", qty: 1 }])).toBeNull();
    expect(parseCart([])).toBeNull();
    expect(parseCart(Array.from({ length: 31 }, () => ({ variantId: V1, qty: 1 })))).toBeNull();
  });
  it("variant price first, then a lower sale price, then the price", () => {
    expect(unitPrice({ priceUzs: 100000, salePriceUzs: 80000 }, { priceUzs: 120000 })).toBe(120000);
    expect(unitPrice({ priceUzs: 100000, salePriceUzs: 80000 }, { priceUzs: null })).toBe(80000);
    expect(unitPrice({ priceUzs: 100000, salePriceUzs: null }, { priceUzs: null })).toBe(100000);
  });
});

describe("checkout and statuses", () => {
  it("delivery needs an address; online payment needs a provider", () => {
    const ok = parseCheckout({ name: "Ali", phone: "90 123 45 67", fulfilment: "pickup", payMode: "on_pickup", promoCode: "yangi-10" });
    expect(ok).toEqual({ ok: true, value: { name: "Ali", phone: "+998901234567", fulfilment: "pickup", address: null, payMode: "on_pickup", provider: null, note: null, promoCode: "YANGI-10" } });
    const bad = parseCheckout({ name: "", phone: "1", fulfilment: "delivery", address: "", payMode: "online" });
    expect(bad.ok ? null : bad.errors).toEqual({ name: "required", phone: "phone", address: "address", provider: "required" });
  });
  it("statuses only move forward", () => {
    expect(canMove("pending_payment", "new")).toBe(true);
    expect(canMove("new", "ready")).toBe(true);
    expect(canMove("ready", "picked_up")).toBe(true);
    expect(canMove("picked_up", "cancelled")).toBe(false);
    expect(canMove("new", "picked_up")).toBe(false);
    expect(canMove("cancelled", "new")).toBe(false);
  });
});

describe("extra steps (F23)", () => {
  const all = ["accepted", "packing", "on_the_way"];
  const o = (status: string, step: string | null = null, fulfilment = "pickup") => ({ status, step, fulfilment });
  it("goes through the store's steps only, in order", () => {
    expect(nextStep(o("new"), all)).toBe("accepted");
    expect(nextStep(o("new", "accepted"), all)).toBe("packing");
    expect(nextStep(o("new", "packing"), all)).toBeNull();
    expect(nextStep(o("new"), ["packing"])).toBe("packing");
    expect(nextStep(o("new"), [])).toBeNull();
    // The superadmin switched "accepted" off meanwhile.
    expect(nextStep(o("new", "accepted"), ["packing"])).toBe("packing");
    expect(nextStep(o("new", "packing"), ["accepted"])).toBeNull();
  });
  it("'on the way' is for a ready delivery, never for pickup", () => {
    expect(nextStep(o("ready", null, "delivery"), all)).toBe("on_the_way");
    expect(nextStep(o("ready"), all)).toBeNull();
    expect(nextStep(o("picked_up", null, "delivery"), all)).toBeNull();
  });
  it("keeps known steps in the fixed order", () => {
    expect(parseOrderSteps(["on_the_way", "hack", "accepted"])).toEqual(["accepted", "on_the_way"]);
  });
});
