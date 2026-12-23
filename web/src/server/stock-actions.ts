"use server";
// Form actions for the cabinet "Ombor" page (Stage 9). Thin: the person and the
// store come from the session; stock.ts checks rights and input.
import { refresh } from "next/cache";
import type { FieldErrors } from "@/lib/catalog";
import * as stock from "./stock";
import { takeToken } from "./rate-limit";
import { getTenant } from "./tenant";

export type StockFormState = { attempt: number; saved?: boolean; delta?: number; errors?: FieldErrors; values?: Record<string, string> };

const str = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
};

async function actor() {
  const t = await getTenant();
  return t ? stock.stockActor(t) : null;
}

const fields = (fd: FormData, keys: readonly string[]) => Object.fromEntries(keys.map((k) => [k, str(fd, k)]));

async function run(prev: StockFormState, values: Record<string, string>, work: (a: stock.StockActor) => Promise<stock.StockResult>): Promise<StockFormState> {
  const a = await actor();
  if (!a) return { attempt: prev.attempt + 1, errors: { _form: "unauthorized" } };
  // 60 writes a minute per person is far above a busy delivery day, far below a script.
  if (!takeToken(`stock:${a.userId}`, 60, 60_000)) return { attempt: prev.attempt + 1, errors: { _form: "tooManyRequests" }, values };
  const r = await work(a);
  if (!r.ok) return { attempt: prev.attempt + 1, errors: r.errors, values };
  refresh();
  return { attempt: prev.attempt + 1, saved: true, delta: r.delta };
}

const VARIANT_FIELDS = ["size", "color", "sku", "barcode", "price", "lowStockAt"] as const;

export async function addVariantAction(prev: StockFormState, fd: FormData): Promise<StockFormState> {
  const values = fields(fd, [...VARIANT_FIELDS, "productId"]);
  return run(prev, values, (a) => stock.addVariant(a, values.productId, values));
}

export async function updateVariantAction(prev: StockFormState, fd: FormData): Promise<StockFormState> {
  const values = fields(fd, VARIANT_FIELDS);
  return run(prev, values, (a) => stock.updateVariant(a, str(fd, "id"), values));
}

export async function archiveVariantAction(prev: StockFormState, fd: FormData): Promise<StockFormState> {
  return run(prev, {}, (a) => stock.archiveVariant(a, str(fd, "id"), str(fd, "archived") === "1"));
}

export async function receiveAction(prev: StockFormState, fd: FormData): Promise<StockFormState> {
  const values = fields(fd, ["variantId", "qty", "batchNo", "unitCost", "receivedOn", "serials"]);
  return run(prev, values, (a) => stock.receiveStock(a, values, str(fd, "idem")));
}

export async function countAction(prev: StockFormState, fd: FormData): Promise<StockFormState> {
  const values = fields(fd, ["variantId", "counted", "reason"]);
  return run(prev, values, (a) => stock.countStock(a, values));
}

export async function adjustAction(prev: StockFormState, fd: FormData): Promise<StockFormState> {
  const values = fields(fd, ["variantId", "qty", "reason"]);
  return run(prev, values, (a) => stock.adjustStock(a, values));
}
