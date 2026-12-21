// Fiscal receipt lines (Stage 11; F21, F30). Pure functions shared by checkout,
// the payment webhooks and the receipt worker. Money is in tiyin (1 so'm = 100).
//   * Payme makes the receipt itself from the "detail" we return in
//     CheckPerformTransaction: sum(price * count) - sum(discount) = amount.
//   * Click gets the lines after the payment (ofd_data/submit_items). Field names
//     follow Click's parameter table as far as it could be read (ASSUMPTION #92,
//     to be checked in the Click sandbox before going live).
import { createHash } from "node:crypto";

export type FiscalFields = { mxik: string | null; packageCode: string | null; vatPercent: number | null };

/** A product can go on an online receipt only with all three fields. */
export function fiscalReady(p: FiscalFields): boolean {
  return !!p.mxik && /^\d{17}$/.test(p.mxik) && !!p.packageCode && /^\d{1,20}$/.test(p.packageCode) && p.vatPercent !== null && p.vatPercent >= 0 && p.vatPercent <= 30;
}

export type FiscalLine = FiscalFields & { title: string; unitPriceUzs: number; qty: number };

export type ReceiptItem = {
  title: string;
  mxik: string;
  packageCode: string;
  vatPercent: number;
  qty: number;
  unitTiyin: number;
  /** unitTiyin * qty, before the discount. */
  grossTiyin: number;
  discountTiyin: number;
  /** VAT inside the paid sum (gross - discount). */
  vatTiyin: number;
};

/**
 * Receipt lines for an order. The order discount is spread over the lines in
 * proportion to their sums (largest remainder), so the lines add up exactly.
 * Returns null when a line lacks a fiscal field.
 */
export function receiptItems(lines: FiscalLine[], discountUzs: number): ReceiptItem[] | null {
  if (lines.length === 0 || lines.some((l) => !fiscalReady(l))) return null;
  const gross = lines.map((l) => l.unitPriceUzs * 100 * l.qty);
  const total = gross.reduce((s, g) => s + g, 0);
  const discount = Math.max(0, Math.min(discountUzs * 100, total));
  const exact = gross.map((g) => (total ? (discount * g) / total : 0));
  const share = exact.map(Math.floor);
  let left = discount - share.reduce((s, x) => s + x, 0);
  const order = exact.map((x, i) => [x - Math.floor(x), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of order) {
    if (left <= 0) break;
    share[i]! += 1;
    left--;
  }
  return lines.map((l, i) => {
    const paid = gross[i]! - share[i]!;
    return {
      title: l.title.slice(0, 128),
      mxik: l.mxik!,
      packageCode: l.packageCode!,
      vatPercent: l.vatPercent!,
      qty: l.qty,
      unitTiyin: l.unitPriceUzs * 100,
      grossTiyin: gross[i]!,
      discountTiyin: share[i]!,
      vatTiyin: Math.round((paid * l.vatPercent!) / (100 + l.vatPercent!)),
    };
  });
}

export const paidTiyin = (items: ReceiptItem[]) => items.reduce((s, i) => s + i.grossTiyin - i.discountTiyin, 0);

/** Payme CheckPerformTransaction "detail" (receipt_type 0 = sale). */
export function paymeDetail(items: ReceiptItem[]) {
  return {
    receipt_type: 0,
    items: items.map((i) => ({
      title: i.title,
      price: i.unitTiyin,
      count: i.qty,
      code: i.mxik,
      package_code: i.packageCode,
      vat_percent: i.vatPercent,
      ...(i.discountTiyin > 0 ? { discount: i.discountTiyin } : {}),
    })),
  };
}

/** Body of Click POST /v2/merchant/payment/ofd_data/submit_items (ASSUMPTION #92). */
export function clickSubmitBody(serviceId: string, paymentId: string, items: ReceiptItem[]) {
  return {
    service_id: Number(serviceId),
    payment_id: Number(paymentId),
    items: items.map((i) => ({
      Name: i.title,
      SPIC: i.mxik,
      PackageCode: i.packageCode,
      GoodPrice: i.unitTiyin,
      Price: i.grossTiyin - i.discountTiyin,
      Amount: i.qty,
      VAT: i.vatTiyin,
      VATPercent: i.vatPercent,
      Discount: i.discountTiyin,
      Other: 0,
    })),
    received_ecash: paidTiyin(items),
    received_cash: 0,
    received_card: 0,
  };
}

/** Click Merchant API header: "merchant_user_id:sha1(timestamp + secret_key):timestamp". */
export function clickAuthHeader(merchantUserId: string, secretKey: string, nowSeconds: number): string {
  const ts = String(Math.floor(nowSeconds));
  return `${merchantUserId}:${createHash("sha1").update(ts + secretKey).digest("hex")}:${ts}`;
}

export const FISCAL_MAX_ATTEMPTS = 8;

/** Wait before the next try: 1, 2, 4 ... minutes, at most 6 hours. */
export function retryDelayMs(attempts: number): number {
  return Math.min(2 ** Math.max(0, attempts - 1), 360) * 60_000;
}
