"use server";
// Form actions for returns and reviews (Stage 12). Thin: who acts comes from
// the session only (customer cookie, cabinet tenant, admin staff); the service
// checks the rest and the database checks the money again.
import { refresh } from "next/cache";
import type { FieldErrors } from "@/lib/catalog";
import { RETURN_PHOTO_MAX_BYTES } from "@/lib/returns";
import { getStaffSession } from "./auth";
import { getCustomer } from "./customer-auth";
import { orderActor } from "./orders";
import { takeToken } from "./rate-limit";
import * as returns from "./returns";
import { getTenant } from "./tenant";

export type ReturnFormState = { attempt: number; saved?: boolean; errors?: FieldErrors };

const str = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
};
const done = (prev: ReturnFormState, r: returns.ReturnResult): ReturnFormState => {
  if (r.ok) refresh();
  return r.ok ? { attempt: prev.attempt + 1, saved: true } : { attempt: prev.attempt + 1, errors: r.errors };
};
const LOCALES = ["uz", "cy", "ru"] as const;
const policyFrom = (fd: FormData) => ({ days: str(fd, "days"), terms: Object.fromEntries(LOCALES.map((l) => [l, str(fd, `terms_${l}`)])) });

// ------------------------------------------------------------------ the customer

export async function requestReturnAction(prev: ReturnFormState, fd: FormData): Promise<ReturnFormState> {
  const c = await getCustomer();
  if (!c) return { attempt: prev.attempt + 1, errors: { _form: "signIn" } };
  if (!takeToken(`return:${c.id}`, 5, 3_600_000)) return { attempt: prev.attempt + 1, errors: { _form: "tooMany" } };
  const qty: Record<string, unknown> = {};
  for (const [k, v] of fd.entries()) if (k.startsWith("qty_")) qty[k.slice(4)] = v;
  const file = fd.get("photo");
  let photo: Buffer | null = null;
  if (file instanceof File && file.size > 0) {
    if (file.size > RETURN_PHOTO_MAX_BYTES) return { attempt: prev.attempt + 1, errors: { photo: "imageTooBig" } };
    photo = Buffer.from(await file.arrayBuffer());
  }
  return done(prev, await returns.requestReturn(c, { number: str(fd, "number"), reason: str(fd, "reason"), description: str(fd, "description"), qty }, photo));
}

export async function withdrawReturnAction(prev: ReturnFormState, fd: FormData): Promise<ReturnFormState> {
  const c = await getCustomer();
  if (!c) return { attempt: prev.attempt + 1, errors: { _form: "signIn" } };
  return done(prev, await returns.withdrawReturn(c, str(fd, "id")));
}

export async function reviewAction(prev: ReturnFormState, fd: FormData): Promise<ReturnFormState> {
  const c = await getCustomer();
  if (!c) return { attempt: prev.attempt + 1, errors: { _form: "signIn" } };
  if (!takeToken(`review:${c.id}`, 10, 3_600_000)) return { attempt: prev.attempt + 1, errors: { _form: "tooMany" } };
  return done(prev, await returns.submitReview(c, { number: str(fd, "number"), rating: str(fd, "rating"), body: str(fd, "body") }));
}

// ------------------------------------------------------------------ the store

async function storeActor() {
  const t = await getTenant();
  return t ? orderActor(t) : null;
}

export async function approveReturnAction(prev: ReturnFormState, fd: FormData): Promise<ReturnFormState> {
  const a = await storeActor();
  if (!a) return { attempt: prev.attempt + 1, errors: { _form: "forbidden" } };
  return done(prev, await returns.approveReturn(a, str(fd, "id"), str(fd, "method"), str(fd, "restock")));
}

export async function rejectReturnAction(prev: ReturnFormState, fd: FormData): Promise<ReturnFormState> {
  const a = await storeActor();
  if (!a) return { attempt: prev.attempt + 1, errors: { _form: "forbidden" } };
  return done(prev, await returns.rejectReturn(a, str(fd, "id"), str(fd, "note")));
}

export async function retryRefundAction(prev: ReturnFormState, fd: FormData): Promise<ReturnFormState> {
  const a = await storeActor();
  if (!a?.enabled) return { attempt: prev.attempt + 1, errors: { _form: "forbidden" } };
  if (!takeToken(`refund-retry:${a.storeId}`, 10, 600_000)) return { attempt: prev.attempt + 1, errors: { _form: "tooMany" } };
  return done(prev, await returns.clickRefund(a, str(fd, "id")));
}

export async function storePolicyAction(prev: ReturnFormState, fd: FormData): Promise<ReturnFormState> {
  const a = await storeActor();
  if (!a?.enabled) return { attempt: prev.attempt + 1, errors: { _form: "forbidden" } };
  return done(prev, await returns.saveStorePolicy(a, policyFrom(fd)));
}

export async function replyReviewAction(prev: ReturnFormState, fd: FormData): Promise<ReturnFormState> {
  const t = await getTenant();
  if (!t?.store) return { attempt: prev.attempt + 1, errors: { _form: "forbidden" } };
  return done(prev, await returns.replyToReview({ userId: t.session.userId, storeId: t.store.id }, str(fd, "id"), str(fd, "reply")));
}

// ------------------------------------------------------------------ the mall

export async function mallPolicyAction(prev: ReturnFormState, fd: FormData): Promise<ReturnFormState> {
  const s = await getStaffSession("admin");
  if (!s) return { attempt: prev.attempt + 1, errors: { _form: "forbidden" } };
  return done(prev, await returns.saveMallPolicy({ userId: s.userId, isSuperadmin: s.role === "superadmin" }, policyFrom(fd)));
}

export async function moderateReviewAction(prev: ReturnFormState, fd: FormData): Promise<ReturnFormState> {
  const s = await getStaffSession("admin");
  if (!s) return { attempt: prev.attempt + 1, errors: { _form: "forbidden" } };
  return done(prev, await returns.moderateReview({ userId: s.userId, access: s.access }, str(fd, "id"), str(fd, "action"), str(fd, "reason")));
}
