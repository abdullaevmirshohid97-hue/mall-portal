"use server";
// Cabinet actions for products (Stage 2B). Thin: who is asking comes from
// getTenant() (session + store membership from the DB), never from the form;
// the product service checks permission, validates and audits.
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import type { FieldErrors } from "@/lib/catalog";
import type { PublishGap } from "@/lib/products";
import { isLocale, type Locale } from "@/lib/routing";
import * as products from "./products";
import { getTenant, tenantActor, type TenantActor } from "./tenant";

export type ProductFormState = {
  errors?: FieldErrors;
  gaps?: PublishGap[];
  saved?: boolean;
  values?: Record<string, unknown>;
  attempt: number;
};

export type SmallResult = { ok: true } | { ok: false; error: string };

const str = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v : undefined;
};
const localeOf = (fd: FormData): Locale => {
  const l = str(fd, "locale");
  return isLocale(l) ? l : "uz";
};

async function actor(): Promise<TenantActor | null> {
  const t = await getTenant();
  return t ? tenantActor(t) : null;
}

function productFields(fd: FormData) {
  return {
    name: { uz: str(fd, "name.uz"), cy: str(fd, "name.cy"), ru: str(fd, "name.ru") },
    description: { uz: str(fd, "description.uz"), cy: str(fd, "description.cy"), ru: str(fd, "description.ru") },
    price: str(fd, "price"),
    salePrice: str(fd, "salePrice"),
    mxik: str(fd, "mxik"),
    categoryId: str(fd, "categoryId"),
    inStock: fd.get("inStock") === "on",
    status: str(fd, "status"),
  };
}

const firstError = (r: products.ProductResult) => (r.ok ? "" : (Object.values(r.errors)[0] ?? "unknown"));

export async function saveProductAction(prev: ProductFormState, fd: FormData): Promise<ProductFormState> {
  const who = await actor();
  const attempt = prev.attempt + 1;
  if (!who) return { errors: { _form: "unauthorized" }, attempt };
  const id = str(fd, "id");
  const values = productFields(fd);
  const result = id ? await products.updateProduct(who, id, values) : await products.createProduct(who, values);
  if (!result.ok) return { errors: result.errors, gaps: result.gaps, values, attempt };
  // A new product opens in edit mode right away, so the owner can add photos.
  if (!id) redirect(`/${localeOf(fd)}/products?edit=${result.id}&created=1`);
  refresh();
  return { saved: true, attempt };
}

export async function deleteProductAction(fd: FormData): Promise<void> {
  const who = await actor();
  const id = str(fd, "id");
  if (who && id) await products.deleteProduct(who, id);
  redirect(`/${localeOf(fd)}/products`);
}

export async function reorderProductsAction(orderedIds: string[]): Promise<SmallResult> {
  const who = await actor();
  if (!who) return { ok: false, error: "unauthorized" };
  const r = await products.reorderProducts(who, orderedIds);
  return r.ok ? { ok: true } : { ok: false, error: firstError(r) };
}

/** One photo per call; the browser uploads the files one after another. */
export async function uploadProductImageAction(fd: FormData): Promise<SmallResult> {
  const who = await actor();
  if (!who) return { ok: false, error: "unauthorized" };
  const r = await products.addProductImage(who, str(fd, "productId") ?? "", fd.get("file"));
  return r.ok ? { ok: true } : { ok: false, error: firstError(r) };
}

export async function deleteProductImageAction(imageId: string): Promise<SmallResult> {
  const who = await actor();
  if (!who) return { ok: false, error: "unauthorized" };
  const r = await products.deleteProductImage(who, imageId);
  if (r.ok) refresh();
  return r.ok ? { ok: true } : { ok: false, error: firstError(r) };
}

export async function setProductCoverAction(imageId: string): Promise<SmallResult> {
  const who = await actor();
  if (!who) return { ok: false, error: "unauthorized" };
  const r = await products.setProductCover(who, imageId);
  if (r.ok) refresh();
  return r.ok ? { ok: true } : { ok: false, error: firstError(r) };
}
