// Store payment connections (Stage 8; PRD F22, F31). Pure helpers shared by the
// cabinet, the webhooks and tests: which provider takes which cards, what a key
// form must contain, and how checkout links are built. No secrets live here.

export const PROVIDERS = ["payme", "click", "atmos"] as const;
export type Provider = (typeof PROVIDERS)[number];

export const CARDS = ["uzcard", "humo", "visa", "mastercard"] as const;
export type Card = (typeof CARDS)[number];

/**
 * Cards each provider takes online (RESEARCH 2.4). Payme's docs name only Uzcard
 * and HUMO; Visa/Mastercard go through ATMOS (ASSUMPTION #89). Click may take
 * Visa/Mastercard under some contracts: the store says so in its key form.
 */
export const PROVIDER_CARDS: Record<Provider, readonly Card[]> = {
  payme: ["uzcard", "humo"],
  click: ["uzcard", "humo"],
  atmos: ["uzcard", "humo", "visa", "mastercard"],
};

export const CREDENTIAL_STATUSES = ["pending", "active", "retired", "revoked"] as const;
export type CredentialStatus = (typeof CREDENTIAL_STATUSES)[number];

export const PAYMENT_STATUSES = ["created", "pending", "paid", "cancelled", "refunded"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

/** A retired key still checks webhooks of older transactions this long (ARCHITECTURE 5.1, ASSUMPTION #33). */
export const GRACE_HOURS = 72;
/** A test payment is 1 000 so'm: the smallest amount the providers accept comfortably. */
export const TEST_AMOUNT_UZS = 1000;
/** An unpaid payment link stops working after this many minutes. */
export const PAYMENT_TTL_MIN = 30;

export const isProvider = (v: unknown): v is Provider => typeof v === "string" && (PROVIDERS as readonly string[]).includes(v);

export const toTiyin = (uzs: number): number => uzs * 100;

/** What a key form must contain per provider. Public fields are ids the provider prints openly. */
export type CredentialInput =
  | { provider: "payme"; publicConfig: { merchantId: string }; secret: string }
  | { provider: "click"; publicConfig: { serviceId: string; merchantId: string; merchantUserId: string; visaMastercard: boolean }; secret: string }
  | { provider: "atmos"; publicConfig: { storeId: string }; secret: string };

export type CredentialErrors = Partial<Record<string, string>>;

const PAYME_ID = /^[0-9a-f]{24}$/i;
const DIGITS = /^[0-9]{1,12}$/;
const PRINTABLE = /^[\x21-\x7e]+$/;

function secretOk(s: string, min: number, max: number) {
  return s.length >= min && s.length <= max && PRINTABLE.test(s);
}

/**
 * Validates a key form. Strings are trimmed; the secret is checked for shape
 * only (the provider proves it with a test payment).
 */
export function parseCredentialInput(raw: Record<string, unknown>): { ok: true; value: CredentialInput } | { ok: false; errors: CredentialErrors } {
  const s = (k: string) => (typeof raw[k] === "string" ? (raw[k] as string).trim() : "");
  const provider = s("provider");
  const errors: CredentialErrors = {};
  if (provider === "payme") {
    const merchantId = s("merchantId");
    const key = s("secret");
    if (!PAYME_ID.test(merchantId)) errors.merchantId = "invalid";
    if (!secretOk(key, 16, 128)) errors.secret = "invalid";
    return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value: { provider, publicConfig: { merchantId: merchantId.toLowerCase() }, secret: key } };
  }
  if (provider === "click") {
    const serviceId = s("serviceId");
    const merchantId = s("merchantId");
    const merchantUserId = s("merchantUserId");
    const key = s("secret");
    if (!DIGITS.test(serviceId)) errors.serviceId = "invalid";
    if (!DIGITS.test(merchantId)) errors.merchantId = "invalid";
    if (!DIGITS.test(merchantUserId)) errors.merchantUserId = "invalid";
    if (!secretOk(key, 8, 128)) errors.secret = "invalid";
    const visaMastercard = raw.visaMastercard === "on" || raw.visaMastercard === true;
    return Object.keys(errors).length
      ? { ok: false, errors }
      : { ok: true, value: { provider, publicConfig: { serviceId, merchantId, merchantUserId, visaMastercard }, secret: key } };
  }
  if (provider === "atmos") {
    const storeId = s("storeId");
    const consumerKey = s("consumerKey");
    const consumerSecret = s("consumerSecret");
    if (!DIGITS.test(storeId)) errors.storeId = "invalid";
    if (!secretOk(consumerKey, 8, 128)) errors.consumerKey = "invalid";
    if (!secretOk(consumerSecret, 8, 128)) errors.consumerSecret = "invalid";
    return Object.keys(errors).length
      ? { ok: false, errors }
      : { ok: true, value: { provider, publicConfig: { storeId }, secret: JSON.stringify({ consumerKey, consumerSecret }) } };
  }
  return { ok: false, errors: { provider: "invalid" } };
}

/** Last 4 characters of the (main) secret: enough to tell versions apart, useless to an attacker. */
export function fingerprintOf(input: CredentialInput): string {
  const main = input.provider === "atmos" ? (JSON.parse(input.secret) as { consumerSecret: string }).consumerSecret : input.secret;
  return `…${main.slice(-4)}`;
}

/** Cards a connected key lets the store take. */
export function cardsOf(provider: Provider, publicConfig: unknown): Card[] {
  if (provider === "click" && (publicConfig as { visaMastercard?: boolean } | null)?.visaMastercard) return [...CARDS];
  return [...PROVIDER_CARDS[provider]];
}

export type KeyForCheck = { id: string; status: string; graceUntil: Date | null };

/** May this key still sign provider requests now? Revoked never; retired only inside its grace time. */
export function keyAccepted(k: KeyForCheck, now: Date): boolean {
  if (k.status === "pending" || k.status === "active") return true;
  if (k.status === "retired") return k.graceUntil !== null && k.graceUntil > now;
  return false;
}

/**
 * A request signed with key `signer` may act on a payment made with key `paymentKeyId`
 * when it is the same key, or the signer is the store's active key (after a rotation
 * the provider signs everything with the new key).
 */
export function signerMayActOn(signer: { id: string; status: string }, paymentKeyId: string): boolean {
  return signer.id === paymentKeyId || signer.status === "active";
}

/** Payme hosted checkout: <host>/base64("m=..;ac.payment_id=..;a=<tiyin>;l=..;c=<return>"). */
export function paymeCheckoutUrl(opts: { host: string; merchantId: string; paymentId: string; amountUzs: number; lang: string; returnUrl: string }): string {
  const lang = opts.lang === "ru" ? "ru" : "uz";
  const params = `m=${opts.merchantId};ac.payment_id=${opts.paymentId};a=${toTiyin(opts.amountUzs)};l=${lang};c=${opts.returnUrl}`;
  return `${opts.host.replace(/\/$/, "")}/${Buffer.from(params, "utf8").toString("base64")}`;
}

/** Click hosted page: my.click.uz/services/pay?service_id=..&merchant_id=..&amount=..&transaction_param=..&return_url=.. */
export function clickCheckoutUrl(opts: { host: string; serviceId: string; merchantId: string; paymentId: string; amountUzs: number; returnUrl: string }): string {
  const u = new URL("/services/pay", opts.host);
  u.searchParams.set("service_id", opts.serviceId);
  u.searchParams.set("merchant_id", opts.merchantId);
  u.searchParams.set("amount", String(opts.amountUzs));
  u.searchParams.set("transaction_param", opts.paymentId);
  u.searchParams.set("return_url", opts.returnUrl);
  return u.toString();
}

/** Trusted networks: "1.2.3.4", "1.2.3.0/24". IPv4 only (the providers publish IPv4). Empty list = no IP check. */
export function ipAllowed(ip: string, list: string[]): boolean {
  if (list.length === 0) return true;
  const toInt = (a: string) => {
    const p = a.split(".");
    if (p.length !== 4 || p.some((x) => !/^\d{1,3}$/.test(x) || Number(x) > 255)) return null;
    return p.reduce((n, x) => n * 256 + Number(x), 0);
  };
  const v = toInt(ip.replace(/^::ffff:/, ""));
  if (v === null) return false;
  return list.some((entry) => {
    const [base, bitsRaw] = entry.trim().split("/");
    const b = toInt(base);
    if (b === null) return false;
    const bits = bitsRaw === undefined ? 32 : Number(bitsRaw);
    if (!Number.isInteger(bits) || bits < 0 || bits > 32) return false;
    const size = 2 ** (32 - bits);
    return Math.floor(v / size) === Math.floor(b / size);
  });
}

export const parseIpList = (raw: string | undefined): string[] =>
  (raw ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
