// Envelope encryption of payment keys (Stage 8 A; S9). What these tests protect:
// a secret comes back only with the right master key AND the right store and
// provider; any change to the stored text is detected; old master keys keep
// working after a new one becomes active.
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { openSecret, parseKeyring, sealSecret, secretAad } from "./payment-crypto";

const k1 = randomBytes(32).toString("base64");
const k2 = randomBytes(32).toString("base64");
const aad = secretAad("store-1", "payme");

describe("payment-crypto", () => {
  it("round trip; the stored text does not contain the secret", () => {
    const ring = parseKeyring(`k1:${k1}`, "k1");
    const s = sealSecret("super-secret-key", aad, ring);
    expect(s.masterKeyId).toBe("k1");
    expect(s.ciphertext).not.toContain("super");
    expect(openSecret(s.ciphertext, s.masterKeyId, aad, ring)).toBe("super-secret-key");
  });

  it("the same secret encrypts differently every time (random data key and IV)", () => {
    const ring = parseKeyring(`k1:${k1}`, "k1");
    expect(sealSecret("x", aad, ring).ciphertext).not.toBe(sealSecret("x", aad, ring).ciphertext);
  });

  it("a ciphertext copied to another store or provider does not open", () => {
    const ring = parseKeyring(`k1:${k1}`, "k1");
    const s = sealSecret("secret", aad, ring);
    expect(() => openSecret(s.ciphertext, "k1", secretAad("store-2", "payme"), ring)).toThrow();
    expect(() => openSecret(s.ciphertext, "k1", secretAad("store-1", "click"), ring)).toThrow();
  });

  it("tampering is detected", () => {
    const ring = parseKeyring(`k1:${k1}`, "k1");
    const parts = sealSecret("secret", aad, ring).ciphertext.split(".");
    parts[6] = Buffer.from("tampered").toString("base64url");
    expect(() => openSecret(parts.join("."), "k1", aad, ring)).toThrow();
  });

  it("master key rotation: new secrets use k2, old ones still open with k1", () => {
    const old = sealSecret("old", aad, parseKeyring(`k1:${k1}`, "k1"));
    const ring = parseKeyring(`k1:${k1},k2:${k2}`, "k2");
    const fresh = sealSecret("new", aad, ring);
    expect(fresh.masterKeyId).toBe("k2");
    expect(openSecret(old.ciphertext, "k1", aad, ring)).toBe("old");
    expect(openSecret(fresh.ciphertext, "k2", aad, ring)).toBe("new");
    expect(() => openSecret(fresh.ciphertext, "k1", aad, ring)).toThrow();
  });

  it("refuses a bad keyring", () => {
    expect(() => parseKeyring("", "k1")).toThrow();
    expect(() => parseKeyring(`k1:${randomBytes(16).toString("base64")}`, "k1")).toThrow();
    expect(() => parseKeyring(`k1:${k1}`, "k2")).toThrow();
  });
});
