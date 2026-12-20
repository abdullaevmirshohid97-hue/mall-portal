"use server";
// Form actions for promotions (F6), cabinet and admin. Thin: who is asking comes
// from the session (cabinet: getTenant(); admin: 2FA session), the service
// checks the permission, validates and audits.
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import type { FieldErrors } from "@/lib/catalog";
import { isLocale, type Locale } from "@/lib/routing";
import { getStaffSession } from "./auth";
import * as promos from "./promotions";
import { getTenant } from "./tenant";

export type PromoFormState = {
  errors?: FieldErrors;
  saved?: boolean;
  status?: string;
  values?: Record<string, unknown>;
  attempt: number;
};

export type SmallPromoResult = { ok: true } | { ok: false; error: string };

const str = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v : undefined;
};

function fields(fd: FormData) {
  return {
    title: { uz: str(fd, "title.uz"), cy: str(fd, "title.cy"), ru: str(fd, "title.ru") },
    terms: { uz: str(fd, "terms.uz"), cy: str(fd, "terms.cy"), ru: str(fd, "terms.ru") },
    from: str(fd, "from") ?? "",
    to: str(fd, "to") ?? "",
    productIds: fd.getAll("productIds").filter((v): v is string => typeof v === "string"),
  };
}

const localeOf = (fd: FormData): Locale => {
  const l = str(fd, "locale");
  return isLocale(l) ? l : "uz";
};

async function staff() {
  const s = await getStaffSession("admin");
  return s ? { userId: s.userId, access: s.access } : null;
}

async function tenant() {
  const t = await getTenant();
  return t ? promos.promoActor(t) : null;
}

async function save(prev: PromoFormState, fd: FormData, area: "cabinet" | "admin"): Promise<PromoFormState> {
  const attempt = prev.attempt + 1;
  const values = fields(fd);
  const id = str(fd, "id") || null;
  const intent = str(fd, "intent");
  let result: promos.PromotionResult;
  if (area === "cabinet") {
    const a = await tenant();
    if (!a) return { errors: { _form: "unauthorized" }, attempt };
    result = await promos.saveStorePromotion(a, id, values, intent);
  } else {
    const a = await staff();
    if (!a) return { errors: { _form: "unauthorized" }, attempt };
    result = await promos.saveMallPromotion(a, id, values, intent);
  }
  if (!result.ok) return { errors: result.errors, values, attempt };
  // A new promotion opens on its own page, where the banner can be added.
  if (!id) redirect(`/${localeOf(fd)}/promotions/${result.id}?created=1`);
  refresh();
  return { saved: true, status: result.status, attempt };
}

export async function saveStorePromotionAction(prev: PromoFormState, fd: FormData): Promise<PromoFormState> {
  return save(prev, fd, "cabinet");
}

export async function saveMallPromotionAction(prev: PromoFormState, fd: FormData): Promise<PromoFormState> {
  return save(prev, fd, "admin");
}

const small = (r: promos.PromotionResult): SmallPromoResult => (r.ok ? { ok: true } : { ok: false, error: Object.values(r.errors)[0] ?? "unknown" });

export async function hideStorePromotionAction(id: unknown): Promise<SmallPromoResult> {
  const a = await tenant();
  if (!a) return { ok: false, error: "unauthorized" };
  const r = await promos.hideStorePromotion(a, id);
  if (r.ok) refresh();
  return small(r);
}

export async function deleteStorePromotionAction(id: unknown, locale: unknown): Promise<SmallPromoResult> {
  const a = await tenant();
  if (!a) return { ok: false, error: "unauthorized" };
  const r = await promos.deleteStorePromotion(a, id);
  if (r.ok) redirect(`/${typeof locale === "string" && isLocale(locale) ? locale : "uz"}/promotions`);
  return small(r);
}

export async function hidePromotionAction(id: unknown): Promise<SmallPromoResult> {
  const a = await staff();
  if (!a) return { ok: false, error: "unauthorized" };
  const r = await promos.hidePromotion(a, id);
  if (r.ok) refresh();
  return small(r);
}

export async function deleteMallPromotionAction(id: unknown, locale: unknown): Promise<SmallPromoResult> {
  const a = await staff();
  if (!a) return { ok: false, error: "unauthorized" };
  const r = await promos.deleteMallPromotion(a, id);
  if (r.ok) redirect(`/${typeof locale === "string" && isLocale(locale) ? locale : "uz"}/promotions`);
  return small(r);
}
