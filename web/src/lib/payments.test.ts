// Payment helpers (Stage 8). What these tests protect: key forms accept only the
// right shapes, revoked and expired keys never sign, checkout links carry the
// exact amount, and the provider IP list works.
import { describe, expect, it } from "vitest";
import { cardsOf, clickCheckoutUrl, fingerprintOf, ipAllowed, keyAccepted, parseCredentialInput, paymeCheckoutUrl, signerMayActOn } from "./payments";

describe("parseCredentialInput", () => {
  it("Payme: 24-hex merchant id and a key", () => {
    const r = parseCredentialInput({ provider: "payme", merchantId: " 5E730E8E0B852A417AA49CEB ", secret: "k".repeat(20) });
    expect(r).toEqual({ ok: true, value: { provider: "payme", publicConfig: { merchantId: "5e730e8e0b852a417aa49ceb" }, secret: "k".repeat(20) } });
    expect(parseCredentialInput({ provider: "payme", merchantId: "123", secret: "short" })).toEqual({ ok: false, errors: { merchantId: "invalid", secret: "invalid" } });
  });
  it("Click: numeric ids, a secret, Visa/MC flag", () => {
    const r = parseCredentialInput({ provider: "click", serviceId: "77", merchantId: "11", merchantUserId: "22", secret: "abcdefgh", visaMastercard: "on" });
    expect(r.ok && r.value.publicConfig).toEqual({ serviceId: "77", merchantId: "11", merchantUserId: "22", visaMastercard: true });
    expect(parseCredentialInput({ provider: "click", serviceId: "x", merchantId: "11", merchantUserId: "22", secret: "abcdefgh" }).ok).toBe(false);
  });
  it("ATMOS: store id and the two consumer secrets (kept together as the secret)", () => {
    const r = parseCredentialInput({ provider: "atmos", storeId: "5555", consumerKey: "ck-12345678", consumerSecret: "cs-87654321" });
    expect(r.ok && JSON.parse(r.value.secret)).toEqual({ consumerKey: "ck-12345678", consumerSecret: "cs-87654321" });
    expect(r.ok && fingerprintOf(r.value)).toBe("…4321");
  });
  it("secrets with spaces or control characters and unknown providers are refused", () => {
    expect(parseCredentialInput({ provider: "payme", merchantId: "5e730e8e0b852a417aa49ceb", secret: "has space inside key" }).ok).toBe(false);
    expect(parseCredentialInput({ provider: "paypal" })).toEqual({ ok: false, errors: { provider: "invalid" } });
  });
});

describe("which key may sign", () => {
  const now = new Date("2026-12-21T10:00:00Z");
  it("pending and active yes; retired only inside grace; revoked never", () => {
    expect(keyAccepted({ id: "a", status: "active", graceUntil: null }, now)).toBe(true);
    expect(keyAccepted({ id: "a", status: "pending", graceUntil: null }, now)).toBe(true);
    expect(keyAccepted({ id: "a", status: "retired", graceUntil: new Date(now.getTime() + 1000) }, now)).toBe(true);
    expect(keyAccepted({ id: "a", status: "retired", graceUntil: new Date(now.getTime() - 1000) }, now)).toBe(false);
    expect(keyAccepted({ id: "a", status: "revoked", graceUntil: new Date(now.getTime() + 1000) }, now)).toBe(false);
  });
  it("a payment is touched by its own key or by the active one", () => {
    expect(signerMayActOn({ id: "k1", status: "retired" }, "k1")).toBe(true);
    expect(signerMayActOn({ id: "k2", status: "active" }, "k1")).toBe(true);
    expect(signerMayActOn({ id: "k3", status: "pending" }, "k1")).toBe(false);
  });
});

describe("checkout links", () => {
  it("Payme: base64 of m, ac.payment_id, amount in tiyin, language and return url", () => {
    const url = paymeCheckoutUrl({ host: "https://checkout.paycom.uz/", merchantId: "m1", paymentId: "p1", amountUzs: 1000, lang: "cy", returnUrl: "https://k.uz/uz/payments?p=p1" });
    const decoded = Buffer.from(url.slice("https://checkout.paycom.uz/".length), "base64").toString("utf8");
    expect(decoded).toBe("m=m1;ac.payment_id=p1;a=100000;l=uz;c=https://k.uz/uz/payments?p=p1");
  });
  it("Click: query string with the amount in so'm", () => {
    const u = new URL(clickCheckoutUrl({ host: "https://my.click.uz", serviceId: "77", merchantId: "11", paymentId: "p1", amountUzs: 1000, returnUrl: "https://k.uz/r" }));
    expect(u.pathname).toBe("/services/pay");
    expect(Object.fromEntries(u.searchParams)).toEqual({ service_id: "77", merchant_id: "11", amount: "1000", transaction_param: "p1", return_url: "https://k.uz/r" });
  });
  it("cards per provider: Visa/Mastercard through ATMOS, or Click when the contract has them", () => {
    expect(cardsOf("payme", {})).toEqual(["uzcard", "humo"]);
    expect(cardsOf("atmos", {})).toEqual(["uzcard", "humo", "visa", "mastercard"]);
    expect(cardsOf("click", { visaMastercard: true })).toEqual(["uzcard", "humo", "visa", "mastercard"]);
  });
});

describe("ipAllowed", () => {
  it("empty list allows; exact and CIDR entries; junk refused", () => {
    expect(ipAllowed("1.2.3.4", [])).toBe(true);
    expect(ipAllowed("92.63.207.10", ["92.63.207.0/24"])).toBe(true);
    expect(ipAllowed("92.63.208.10", ["92.63.207.0/24"])).toBe(false);
    expect(ipAllowed("::ffff:10.0.0.5", ["10.0.0.5"])).toBe(true);
    expect(ipAllowed("unknown", ["10.0.0.5"])).toBe(false);
    expect(ipAllowed("10.0.0.5", ["10.0.0.0/40"])).toBe(false);
  });
});
