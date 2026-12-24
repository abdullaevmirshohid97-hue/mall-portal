"use server";
// Cabinet actions for products (Stage 2B). Thin: who is asking comes from
// getTenant() (session + store membership from the DB), never from the form;
// the product service checks permission, validates and audits.
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import type { FieldErrors } from "@/lib/catalog";
import type { PublishGap } from "@/lib/products";
import { isLocale, type Locale } from "@/lib/routing";
import { confirmContent } from "./freshness";
import * as products from "./products";
import { takeToken } from "./rate-limit";
import { getTenant, tenantActor, type TenantActor } from "./tenant";

export type ProductFormState = {
  errors?: FieldErrors;
  gaps?: PublishGap[];
  saved?: boolean;
  /** Status after the save: "pending" means it went to mall review (F9). */
  status?: string;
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
    packageCode: str(fd, "packageCode"),
    vatPercent: str(fd, "vatPercent"),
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
  return { saved: true, status: result.status, attempt };
}

export async function deleteProductAction(fd: FormData): Promise<void> {
  const who = await actor();
  const id = str(fd, "id");
  const r = who && id ? await products.deleteProduct(who, id) : null;
  // Stock history keeps the product (Stage 9): back to its card with the reason.
  if (r && !r.ok && r.errors._form === "hasStock") redirect(`/${localeOf(fd)}/products?edit=${encodeURIComponent(id ?? "")}&blocked=hasStock`);
  redirect(`/${localeOf(fd)}/products`);
}

export async function reorderProductsAction(orderedIds: unknown): Promise<SmallResult> {
  const who = await actor();
  if (!who) return { ok: false, error: "unauthorized" };
  const r = await products.reorderProducts(who, orderedIds);
  return r.ok ? { ok: true } : { ok: false, error: firstError(r) };
}

export async function deleteProductImageAction(imageId: unknown): Promise<SmallResult> {
  if (typeof imageId !== "string") return { ok: false, error: "invalid" };
  const who = await actor();
  if (!who) return { ok: false, error: "unauthorized" };
  const r = await products.deleteProductImage(who, imageId);
  if (r.ok) refresh();
  return r.ok ? { ok: true } : { ok: false, error: firstError(r) };
}

export async function setProductCoverAction(imageId: unknown): Promise<SmallResult> {
  if (typeof imageId !== "string") return { ok: false, error: "invalid" };
  const who = await actor();
  if (!who) return { ok: false, error: "unauthorized" };
  const r = await products.setProductCover(who, imageId);
  if (r.ok) refresh();
  return r.ok ? { ok: true } : { ok: false, error: firstError(r) };
}

/** Cabinet home: "everything is still right" (F20). */
export async function confirmContentAction(): Promise<void> {
  const t = await getTenant();
  const a = t ? tenantActor(t) : null;
  if (!a || !takeToken(`confirm-content:${a.storeId}`, 5, 600_000)) return;
  await confirmContent(a);
  refresh();
}
