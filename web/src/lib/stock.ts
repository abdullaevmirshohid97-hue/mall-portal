// Stock ledger rules shared by the cabinet, the till and the site (Stage 9; PRD F40).
// Pure: no database. The database enforces the same limits again (migration
// 20261228090000_stock): this file only gives friendly errors first.

export const MOVEMENT_KINDS = ["receipt", "sale", "return", "adjust", "count", "reserve", "release", "fulfil"] as const;
export type MovementKind = (typeof MOVEMENT_KINDS)[number];
export const MAX_QTY = 1_000_000;
export const MAX_RECEIPT = 100_000;

export type Availability = "in" | "low" | "out";

/** What a visitor sees: never the number, only "in / few left / out". */
export function availabilityOf(onHand: number, reserved: number, lowStockAt: number): Availability {
  const free = onHand - reserved;
  if (free <= 0) return "out";
  if (free <= lowStockAt) return "low";
  return "in";
}

/** On-hand and reserved changes of one movement (same table as the trigger). */
export function effectOf(kind: MovementKind, qty: number): { onHand: number; reserved: number } {
  switch (kind) {
    case "reserve":
      return { onHand: 0, reserved: qty };
    case "release":
      return { onHand: 0, reserved: -qty };
    case "fulfil":
      return { onHand: -qty, reserved: -qty };
    default:
      return { onHand: qty, reserved: 0 };
  }
}

/** Would the level stay valid (never negative, never more reserved than on hand)? */
export function canApply(level: { onHand: number; reserved: number }, kind: MovementKind, qty: number): boolean {
  const e = effectOf(kind, qty);
  const onHand = level.onHand + e.onHand;
  const reserved = level.reserved + e.reserved;
  return onHand >= 0 && reserved >= 0 && reserved <= onHand;
}

export type VariantLike = { isDefault: boolean; size: string | null; color: string | null; sku: string | null };

/** "M · qora" for a variant, "" for the default one with no options. */
export function variantLabel(v: VariantLike): string {
  return [v.size, v.color].filter(Boolean).join(" · ");
}

type Errors = Record<string, string>;
type Parsed<T> = { ok: true; value: T } | { ok: false; errors: Errors };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SKU = /^[A-Za-z0-9._/-]{1,40}$/;
const BARCODE = /^[0-9A-Za-z]{4,32}$/;

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

function int(v: unknown): number | null {
  const s = typeof v === "number" ? String(v) : text(v).replace(/[\s ]/g, "");
  if (!/^-?\d{1,10}$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) ? n : null;
}

/** EAN-13 / EAN-8 / UPC-A check digit; other formats (Code 128, internal codes) pass as they are. */
export function barcodeValid(code: string): boolean {
  if (!BARCODE.test(code)) return false;
  if (!/^\d+$/.test(code) || ![8, 12, 13].includes(code.length)) return true;
  const digits = code.split("").map(Number);
  const check = digits.pop()!;
  const sum = digits.reverse().reduce((acc, d, i) => acc + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

export type VariantInput = { size: string | null; color: string | null; sku: string | null; barcode: string | null; priceUzs: number | null; lowStockAt: number };

export function parseVariantInput(raw: Record<string, unknown>): Parsed<VariantInput> {
  const errors: Errors = {};
  const size = text(raw.size).slice(0, 41) || null;
  const color = text(raw.color).slice(0, 41) || null;
  if (size && size.length > 40) errors.size = "tooLong";
  if (color && color.length > 40) errors.color = "tooLong";
  const sku = text(raw.sku) || null;
  if (sku && !SKU.test(sku)) errors.sku = "skuFormat";
  const barcode = text(raw.barcode) || null;
  if (barcode && !barcodeValid(barcode)) errors.barcode = "barcodeFormat";
  let priceUzs: number | null = null;
  if (text(raw.price)) {
    priceUzs = int(raw.price);
    if (priceUzs === null || priceUzs < 1 || priceUzs > 2_000_000_000) errors.price = "price";
  }
  let lowStockAt = 2;
  if (text(raw.lowStockAt)) {
    const n = int(raw.lowStockAt);
    if (n === null || n < 0 || n > 100_000) errors.lowStockAt = "invalid";
    else lowStockAt = n;
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { size, color, sku, barcode, priceUzs, lowStockAt } };
}

export type ReceiptInput = { variantId: string; qty: number; batchNo: string | null; unitCostUzs: number | null; receivedOn: string | null };

/** A delivery of goods: quantity, optional batch number, purchase price and date. */
export function parseReceipt(raw: Record<string, unknown>, today: string): Parsed<ReceiptInput> {
  const errors: Errors = {};
  const variantId = text(raw.variantId);
  if (!UUID.test(variantId)) errors.variantId = "required";
  const qty = int(raw.qty);
  if (qty === null || qty < 1 || qty > MAX_RECEIPT) errors.qty = "qty";
  const batchNo = text(raw.batchNo) || null;
  if (batchNo && batchNo.length > 40) errors.batchNo = "tooLong";
  let unitCostUzs: number | null = null;
  if (text(raw.unitCost)) {
    unitCostUzs = int(raw.unitCost);
    if (unitCostUzs === null || unitCostUzs < 0 || unitCostUzs > 2_000_000_000) errors.unitCost = "price";
  }
  const receivedOn = text(raw.receivedOn) || null;
  if (receivedOn && (!/^\d{4}-\d{2}-\d{2}$/.test(receivedOn) || Number.isNaN(Date.parse(receivedOn)) || receivedOn > today)) errors.receivedOn = "date";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { variantId, qty: qty!, batchNo, unitCostUzs, receivedOn } };
}

export type CountInput = { variantId: string; counted: number; reason: string };

/** A stocktake line: what was counted on the shelf; the difference becomes a "count" movement. */
export function parseCount(raw: Record<string, unknown>): Parsed<CountInput> {
  const errors: Errors = {};
  const variantId = text(raw.variantId);
  if (!UUID.test(variantId)) errors.variantId = "required";
  const counted = int(raw.counted);
  if (counted === null || counted < 0 || counted > MAX_QTY) errors.counted = "qty";
  const reason = text(raw.reason).slice(0, 301);
  if (reason.length < 3 || reason.length > 300) errors.reason = "reasonRequired";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { variantId, counted: counted!, reason } };
}

export type AdjustInput = { variantId: string; qty: number; reason: string };

/** A correction with a reason: broken, lost, found. */
export function parseAdjust(raw: Record<string, unknown>): Parsed<AdjustInput> {
  const errors: Errors = {};
  const variantId = text(raw.variantId);
  if (!UUID.test(variantId)) errors.variantId = "required";
  const qty = int(raw.qty);
  if (qty === null || qty === 0 || Math.abs(qty) > MAX_QTY) errors.qty = "qtyNonZero";
  const reason = text(raw.reason).slice(0, 301);
  if (reason.length < 3 || reason.length > 300) errors.reason = "reasonRequired";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { variantId, qty: qty!, reason } };
}

/** Cleans what a scanner or a person typed into a lookup code. */
export function normalizeCode(raw: unknown): string | null {
  const s = text(raw).replace(/\s+/g, "");
  return s && s.length <= 40 && /^[A-Za-z0-9._/-]+$/.test(s) ? s : null;
}

// ------------------------------------------------------------------ serial numbers (F40)

const SERIAL = /^[A-Z0-9][A-Z0-9._/-]{2,39}$/;
/** One serial number as stored: upper case, no spaces; null if it is not one. */
export function normalizeSerial(raw: unknown): string | null {
  const s = typeof raw === "string" ? raw.trim().toUpperCase() : "";
  return SERIAL.test(s) ? s : null;
}

/** The delivery form's list: one per line, or separated by commas or spaces. Null = a bad or repeated number. */
export function parseSerials(raw: unknown, max: number): string[] | null {
  const parts = typeof raw === "string" ? raw.split(/[\s,;]+/).filter(Boolean) : [];
  const list = parts.map(normalizeSerial);
  if (list.some((s) => s === null) || new Set(list).size !== list.length || list.length > max) return null;
  return list as string[];
}
