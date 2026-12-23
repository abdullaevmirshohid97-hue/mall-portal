// Envelope encryption for store payment keys (Stage 8 A; S9, ARCHITECTURE 5.1).
// Each secret gets its own random data key (AES-256-GCM); the data key is
// encrypted with a master key from the environment (PAYMENT_MASTER_KEYS). The
// ciphertext is bound to its store and provider (additional data), so a value
// copied into another store's row does not decrypt. A database dump alone is
// useless: the master key never enters the database.
//
// PAYMENT_MASTER_KEYS="k1:<base64 32 bytes>,k2:<base64 32 bytes>"
// PAYMENT_MASTER_KEY_ID="k2"   (new secrets use it; old ones keep their key id)

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export type Keyring = { activeId: string; keys: Map<string, Buffer> };

const ID = /^[a-z0-9_-]{1,16}$/i;

export function parseKeyring(raw: string | undefined, activeId: string | undefined): Keyring {
  const keys = new Map<string, Buffer>();
  for (const part of (raw ?? "").split(",").map((s) => s.trim()).filter(Boolean)) {
    const i = part.indexOf(":");
    const id = part.slice(0, i);
    const key = Buffer.from(part.slice(i + 1), "base64");
    if (i <= 0 || !ID.test(id) || key.length !== 32) throw new Error("PAYMENT_MASTER_KEYS: each entry is <id>:<base64 of 32 bytes>");
    keys.set(id, key);
  }
  if (!activeId || !keys.has(activeId)) throw new Error("PAYMENT_MASTER_KEY_ID must name one of PAYMENT_MASTER_KEYS");
  return { activeId, keys };
}

let cached: Keyring | undefined;
/** The keyring from the environment; throws (and payments stay off) when it is missing or wrong. */
export function keyringFromEnv(): Keyring {
  cached ??= parseKeyring(process.env.PAYMENT_MASTER_KEYS, process.env.PAYMENT_MASTER_KEY_ID);
  return cached;
}

const b64 = (b: Buffer) => b.toString("base64url");
const unb64 = (s: string) => Buffer.from(s, "base64url");

function gcmSeal(key: Buffer, plain: Buffer, aad: Buffer) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  c.setAAD(aad);
  const ct = Buffer.concat([c.update(plain), c.final()]);
  return [iv, c.getAuthTag(), ct] as const;
}

function gcmOpen(key: Buffer, iv: Buffer, tag: Buffer, ct: Buffer, aad: Buffer) {
  const d = createDecipheriv("aes-256-gcm", key, iv);
  d.setAAD(aad);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(ct), d.final()]);
}

/** "v1.<dek iv>.<dek tag>.<wrapped dek>.<iv>.<tag>.<ciphertext>"; the key id is stored in its own column. */
export function sealSecret(plain: string, aad: string, ring: Keyring): { ciphertext: string; masterKeyId: string } {
  const master = ring.keys.get(ring.activeId)!;
  const dek = randomBytes(32);
  const a = Buffer.from(aad, "utf8");
  const [wIv, wTag, wrapped] = gcmSeal(master, dek, a);
  const [iv, tag, ct] = gcmSeal(dek, Buffer.from(plain, "utf8"), a);
  dek.fill(0);
  return { ciphertext: ["v1", wIv, wTag, wrapped, iv, tag, ct].map((x) => (typeof x === "string" ? x : b64(x))).join("."), masterKeyId: ring.activeId };
}

export function openSecret(sealed: string, masterKeyId: string, aad: string, ring: Keyring): string {
  const parts = sealed.split(".");
  if (parts.length !== 7 || parts[0] !== "v1") throw new Error("payment secret: unknown format");
  const master = ring.keys.get(masterKeyId);
  if (!master) throw new Error("payment secret: master key not configured");
  const [, wIv, wTag, wrapped, iv, tag, ct] = parts.map(unb64);
  const a = Buffer.from(aad, "utf8");
  const dek = gcmOpen(master, wIv, wTag, wrapped, a);
  try {
    return gcmOpen(dek, iv, tag, ct, a).toString("utf8");
  } finally {
    dek.fill(0);
  }
}

/** The additional data that ties a ciphertext to its row's store and provider. */
export const secretAad = (storeId: string, provider: string) => `poytaxt-payment:${storeId}:${provider}`;
