// What these tests protect: a receipt always adds up to exactly the money paid
// (Payme refuses a detail that does not), a line without MXIK / package code /
// VAT never reaches a receipt, and the Click header is built as documented.
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { clickAuthHeader, clickSubmitBody, fiscalReady, paidTiyin, paymeDetail, receiptItems, retryDelayMs, type FiscalLine } from "./fiscal";

const line = (over: Partial<FiscalLine> = {}): FiscalLine => ({ title: "Ko'ylak", mxik: "06109001001000000", packageCode: "1505467", vatPercent: 12, unitPriceUzs: 100_000, qty: 1, ...over });

describe("fiscal fields", () => {
  it("needs all three fields, in the right shape", () => {
    expect(fiscalReady(line())).toBe(true);
    expect(fiscalReady(line({ mxik: null }))).toBe(false);
    expect(fiscalReady(line({ mxik: "123" }))).toBe(false);
    expect(fiscalReady(line({ packageCode: null }))).toBe(false);
    expect(fiscalReady(line({ vatPercent: null }))).toBe(false);
    expect(fiscalReady(line({ vatPercent: 0 }))).toBe(true);
    expect(receiptItems([line(), line({ packageCode: null })], 0)).toBeNull();
  });
});

describe("receipt lines", () => {
  it("spreads an awkward discount so the lines add up to the paid sum exactly", () => {
    const items = receiptItems([line({ unitPriceUzs: 33_333, qty: 3 }), line({ unitPriceUzs: 10_001 }), line({ unitPriceUzs: 7, qty: 2 })], 12_345)!;
    const gross = 33_333 * 3 + 10_001 + 14;
    expect(paidTiyin(items)).toBe((gross - 12_345) * 100);
    expect(items.every((i) => i.discountTiyin >= 0 && i.discountTiyin <= i.grossTiyin)).toBe(true);
    const detail = paymeDetail(items);
    const sum = detail.items.reduce((s, i) => s + i.price * i.count - (i.discount ?? 0), 0);
    expect(sum).toBe((gross - 12_345) * 100);
  });

  it("VAT is the part inside the paid price", () => {
    const [i] = receiptItems([line({ unitPriceUzs: 112_000 })], 0)!;
    expect(i!.vatTiyin).toBe(1_200_000);
    const [z] = receiptItems([line({ vatPercent: 0 })], 0)!;
    expect(z!.vatTiyin).toBe(0);
  });

  it("Click body carries the same money", () => {
    const items = receiptItems([line({ qty: 2 })], 1_000)!;
    const body = clickSubmitBody("123", "456789", items);
    expect(body).toMatchObject({ service_id: 123, payment_id: 456789, received_ecash: 19_900_000 });
    expect(body.items[0]).toMatchObject({ SPIC: "06109001001000000", PackageCode: "1505467", Amount: 2, Price: 19_900_000, GoodPrice: 10_000_000 });
  });
});

describe("Click auth and retries", () => {
  it("header is user:sha1(ts+secret):ts", () => {
    const sha = createHash("sha1").update("1700000000secret").digest("hex");
    expect(clickAuthHeader("42", "secret", 1_700_000_000.7)).toBe(`42:${sha}:1700000000`);
  });

  it("waits longer each time, up to 6 hours", () => {
    expect(retryDelayMs(1)).toBe(60_000);
    expect(retryDelayMs(4)).toBe(8 * 60_000);
    expect(retryDelayMs(20)).toBe(360 * 60_000);
  });
});
