// The site cart (Stage 10): kept in the browser's localStorage, one store at a
// time. Only variant ids and quantities live here; names, prices and stock are
// always asked from the server (quoteCart), so an edited cart cannot change a price.
// No node: imports: client components use this file.

export const MAX_CART_LINES = 30;
export const MAX_LINE_QTY = 20;
/** How the counter takes money for a "pay at pickup" order (cash or a card terminal / QR). */
export const HANDOVER_METHODS = ["cash", "uzcard", "humo", "visa", "mastercard", "click_qr", "payme_qr"] as const;
export type HandoverMethod = (typeof HANDOVER_METHODS)[number];

/** A product option as the public store page shows it (price already with the sale applied). */
export type PublicVariant = { id: string; label: string; priceUzs: number; state: "in" | "low" | "out" };

export type CartItem = { variantId: string; qty: number; store: string };

const KEY = "poytaxt-cart-v1";
const EVENT = "poytaxt-cart";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMPTY: CartItem[] = [];

/** Whatever is stored, back as a clean list (bad entries dropped, limits applied). */
export function parseStoredCart(raw: string | null): CartItem[] {
  if (!raw) return EMPTY;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return EMPTY;
  }
  if (!Array.isArray(data)) return EMPTY;
  const out: CartItem[] = [];
  for (const x of data) {
    if (!x || typeof x !== "object") continue;
    const { variantId, qty, store } = x as Record<string, unknown>;
    if (typeof variantId !== "string" || !UUID.test(variantId) || typeof store !== "string" || !/^[a-z0-9-]{1,80}$/.test(store)) continue;
    if (typeof qty !== "number" || !Number.isInteger(qty) || qty < 1) continue;
    if (out.some((o) => o.variantId === variantId)) continue;
    out.push({ variantId, qty: Math.min(qty, MAX_LINE_QTY), store });
  }
  // One store only: a mixed list keeps the first store's lines.
  const first = out[0]?.store;
  return out.filter((o) => o.store === first).slice(0, MAX_CART_LINES);
}

/** Adds qty of a variant; another store's cart is replaced only when `replace` is true. */
export function addLine(cart: CartItem[], item: CartItem, replace = false): CartItem[] | "otherStore" {
  if (cart.length && cart[0]!.store !== item.store) {
    if (!replace) return "otherStore";
    cart = [];
  }
  const found = cart.find((c) => c.variantId === item.variantId);
  if (found) return cart.map((c) => (c === found ? { ...c, qty: Math.min(MAX_LINE_QTY, c.qty + item.qty) } : c));
  if (cart.length >= MAX_CART_LINES) return cart;
  return [...cart, { ...item, qty: Math.min(MAX_LINE_QTY, Math.max(1, item.qty)) }];
}

export function setLineQty(cart: CartItem[], variantId: string, qty: number): CartItem[] {
  if (qty <= 0) return cart.filter((c) => c.variantId !== variantId);
  return cart.map((c) => (c.variantId === variantId ? { ...c, qty: Math.min(MAX_LINE_QTY, Math.floor(qty)) } : c));
}

// ------------------------------------------------------------------ browser store (useSyncExternalStore)

let cachedRaw: string | null = null;
let cached: CartItem[] = EMPTY;

export function readCart(): CartItem[] {
  if (typeof window === "undefined") return EMPTY;
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    return EMPTY;
  }
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cached = parseStoredCart(raw);
  }
  return cached;
}

export const serverCart = () => EMPTY;

export function writeCart(cart: CartItem[]) {
  try {
    if (cart.length) window.localStorage.setItem(KEY, JSON.stringify(cart));
    else window.localStorage.removeItem(KEY);
  } catch {
    /* private mode: the cart lives only on this page */
  }
  window.dispatchEvent(new Event(EVENT));
}

export function subscribeCart(cb: () => void) {
  const onStorage = (e: StorageEvent) => e.key === KEY && cb();
  window.addEventListener("storage", onStorage);
  window.addEventListener(EVENT, cb);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(EVENT, cb);
  };
}

/** Extra order steps the superadmin may switch on per store (F23), in order. They inform; money and stock follow the status. */
export const ORDER_STEPS = ["accepted", "packing", "on_the_way"] as const;
export type OrderStep = (typeof ORDER_STEPS)[number];
