"use server";
// Form actions for the admin catalog. Thin: read the session, turn FormData into
// a plain object, call the catalog service (which checks the role and validates).
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import type { CardItem, FieldErrors } from "@/lib/catalog";
import { isLocale, type Locale } from "@/lib/routing";
import { PERM_FLAGS } from "@/lib/store-perms";
import { getStaffSession } from "./auth";
import * as catalog from "./catalog";
import { verifyStepUp } from "./step-up";

export type FormState = {
  errors?: FieldErrors;
  missing?: CardItem[];
  saved?: boolean;
  /** What the user typed, so the form can be shown again after an error. */
  values?: Record<string, unknown>;
  /** Bumped on every submit; the form uses it as a key to re-mount with `values`. */
  attempt: number;
};

const str = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v : undefined;
};

function storeFields(fd: FormData) {
  return {
    name: { uz: str(fd, "name.uz"), cy: str(fd, "name.cy"), ru: str(fd, "name.ru") },
    description: { uz: str(fd, "description.uz"), cy: str(fd, "description.cy"), ru: str(fd, "description.ru") },
    slug: str(fd, "slug"),
    unit: str(fd, "unit"),
    phone: str(fd, "phone"),
    telegram: str(fd, "telegram"),
    open: str(fd, "open"),
    close: str(fd, "close"),
    status: str(fd, "status"),
    categoryIds: fd.getAll("categoryIds").filter((v): v is string => typeof v === "string"),
  };
}

function categoryFields(fd: FormData) {
  return {
    name: { uz: str(fd, "name.uz"), cy: str(fd, "name.cy"), ru: str(fd, "name.ru") },
    slug: str(fd, "slug"),
    sortOrder: str(fd, "sortOrder") || "0",
  };
}

const localeOf = (fd: FormData): Locale => {
  const l = str(fd, "locale");
  return isLocale(l) ? l : "uz";
};

/** The actor always comes from the session cookie (2FA required), never from the form. */
async function actor(): Promise<catalog.Actor | null> {
  const session = await getStaffSession("admin");
  return session ? { userId: session.userId, access: session.access } : null;
}

function failed(prev: FormState, result: catalog.ActionResult, values?: Record<string, unknown>): FormState {
  return result.ok
    ? { attempt: prev.attempt + 1 }
    : { errors: result.errors, missing: result.missing, values, attempt: prev.attempt + 1 };
}

const UNAUTHORIZED = (prev: FormState): FormState => ({ errors: { _form: "unauthorized" }, attempt: prev.attempt + 1 });

export async function createStoreAction(prev: FormState, fd: FormData): Promise<FormState> {
  const who = await actor();
  if (!who) return UNAUTHORIZED(prev);
  const values = storeFields(fd);
  const result = await catalog.createStore(who, values);
  if (!result.ok) return failed(prev, result, values);
  redirect(`/${localeOf(fd)}/stores/${result.id}?created=1`);
}

export async function updateStoreAction(prev: FormState, fd: FormData): Promise<FormState> {
  const who = await actor();
  if (!who) return UNAUTHORIZED(prev);
  const values = storeFields(fd);
  const result = await catalog.updateStore(who, str(fd, "id") ?? "", values);
  if (!result.ok) return failed(prev, result, values);
  refresh(); // re-render the page with the saved data (completeness, lists)
  return { saved: true, attempt: prev.attempt + 1 };
}

export async function deleteStoreAction(prev: FormState, fd: FormData): Promise<FormState> {
  const who = await actor();
  if (!who) return UNAUTHORIZED(prev);
  const result = await catalog.deleteStore(who, str(fd, "id") ?? "");
  if (!result.ok) return failed(prev, result);
  redirect(`/${localeOf(fd)}/stores`);
}

/** Superadmin only (checked again in the service). Checkboxes: present = on. Money and data switches need a 2FA code. */
export async function updateStorePermsAction(prev: FormState, fd: FormData): Promise<FormState> {
  const who = await actor();
  if (!who) return UNAUTHORIZED(prev);
  const flags = Object.fromEntries(PERM_FLAGS.map((f) => [f, str(fd, `perm.${f}`)]));
  const result = await catalog.updateStorePerms(who, str(fd, "id") ?? "", { contentMode: str(fd, "contentMode"), flags, steps: fd.getAll("steps"), promoSmsMonthly: str(fd, "promoSmsMonthly") }, str(fd, "version"), () =>
    verifyStepUp("admin", who.userId, str(fd, "code")),
  );
  if (!result.ok) return failed(prev, result);
  refresh();
  return { saved: true, attempt: prev.attempt + 1 };
}

export async function createCategoryAction(prev: FormState, fd: FormData): Promise<FormState> {
  const who = await actor();
  if (!who) return UNAUTHORIZED(prev);
  const values = categoryFields(fd);
  const result = await catalog.createCategory(who, values);
  if (!result.ok) return failed(prev, result, values);
  refresh(); // re-render the page with the saved data (completeness, lists)
  return { saved: true, attempt: prev.attempt + 1 };
}

export async function updateCategoryAction(prev: FormState, fd: FormData): Promise<FormState> {
  const who = await actor();
  if (!who) return UNAUTHORIZED(prev);
  const values = categoryFields(fd);
  const result = await catalog.updateCategory(who, str(fd, "id") ?? "", values);
  if (!result.ok) return failed(prev, result, values);
  refresh(); // re-render the page with the saved data (completeness, lists)
  return { saved: true, attempt: prev.attempt + 1 };
}

export async function deleteCategoryAction(prev: FormState, fd: FormData): Promise<FormState> {
  const who = await actor();
  if (!who) return UNAUTHORIZED(prev);
  const result = await catalog.deleteCategory(who, str(fd, "id") ?? "");
  if (!result.ok) return failed(prev, result);
  redirect(`/${localeOf(fd)}/categories`);
}
