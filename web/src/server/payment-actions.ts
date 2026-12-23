"use server";
// Form actions for payment keys (Stage 8). Thin: the person comes from the
// session, the service checks the store switch, the 2FA code and the input.
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import type { FieldErrors } from "@/lib/catalog";
import { getStaffSession } from "./auth";
import { markManualIssued, retryReceipt } from "./fiscal";
import * as pay from "./payments";
import { clientIp, takeToken } from "./rate-limit";
import { getTenant } from "./tenant";

export type PayFormState = { attempt: number; saved?: boolean; errors?: FieldErrors; values?: Record<string, string> };

const str = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
};

async function actor() {
  const t = await getTenant();
  return t ? pay.payActor(t) : null;
}

async function ip() {
  return clientIp(await headers());
}

function answer(prev: PayFormState, r: pay.PayResult, values?: Record<string, string>): PayFormState {
  if (!r.ok) return { attempt: prev.attempt + 1, errors: r.errors, values };
  refresh();
  return { attempt: prev.attempt + 1, saved: true };
}

/** Public fields only are sent back to the form after an error: never the secret. */
const PUBLIC_FIELDS = ["provider", "merchantId", "serviceId", "merchantUserId", "storeId", "visaMastercard"] as const;

export async function addKeyAction(prev: PayFormState, fd: FormData): Promise<PayFormState> {
  const a = await actor();
  if (!a) return { attempt: prev.attempt + 1, errors: { _form: "unauthorized" } };
  const raw: Record<string, unknown> = {};
  for (const k of [...PUBLIC_FIELDS, "secret", "consumerKey", "consumerSecret"]) raw[k] = str(fd, k);
  const values = Object.fromEntries(PUBLIC_FIELDS.map((k) => [k, str(fd, k)]));
  return answer(prev, await pay.addKey(a, raw, str(fd, "code"), await ip()), values);
}

export async function activateKeyAction(prev: PayFormState, fd: FormData): Promise<PayFormState> {
  const a = await actor();
  if (!a) return { attempt: prev.attempt + 1, errors: { _form: "unauthorized" } };
  return answer(prev, await pay.activateKey(a, str(fd, "id"), str(fd, "code"), await ip()));
}

export async function revokeKeyAction(prev: PayFormState, fd: FormData): Promise<PayFormState> {
  const a = await actor();
  if (!a) return { attempt: prev.attempt + 1, errors: { _form: "unauthorized" } };
  return answer(prev, await pay.revokeKey(a, str(fd, "id"), str(fd, "reason"), str(fd, "code"), await ip()), { reason: str(fd, "reason") });
}

/** Creates a 1 000 so'm test payment and sends the store owner to the provider's page. */
export async function startTestAction(prev: PayFormState, fd: FormData): Promise<PayFormState> {
  const a = await actor();
  if (!a) return { attempt: prev.attempt + 1, errors: { _form: "unauthorized" } };
  if (!takeToken(`pay-test:${a.storeId}`, 10, 10 * 60_000)) return { attempt: prev.attempt + 1, errors: { _form: "tooManyAttempts" } };
  const r = await pay.startTestPayment(a, str(fd, "provider"), str(fd, "locale") || "uz");
  if (!r.ok || !r.url) return answer(prev, r.ok ? { ok: false, errors: { _form: "providerDown" } } : r);
  redirect(r.url);
}

export async function mallRevokeKeyAction(prev: PayFormState, fd: FormData): Promise<PayFormState> {
  const s = await getStaffSession("admin");
  if (!s) return { attempt: prev.attempt + 1, errors: { _form: "unauthorized" } };
  const r = await pay.mallRevokeKey({ userId: s.userId, isSuperadmin: s.role === "superadmin" }, str(fd, "id"), str(fd, "reason"), str(fd, "code"), await ip());
  return answer(prev, r, { reason: str(fd, "reason") });
}

/** Mall: send a failed Click receipt again, or record that the store printed it itself (Stage 11). */
export async function fiscalAction(prev: PayFormState, fd: FormData): Promise<PayFormState> {
  const s = await getStaffSession("admin");
  if (!s) return { attempt: prev.attempt + 1, errors: { _form: "unauthorized" } };
  if (!takeToken(`fiscal:${s.userId}`, 30, 60_000)) return { attempt: prev.attempt + 1, errors: { _form: "tooManyRequests" } };
  const staff = { userId: s.userId, isSuperadmin: s.role === "superadmin" };
  const ok = str(fd, "op") === "manual" ? await markManualIssued(staff, str(fd, "id")) : await retryReceipt(staff, str(fd, "id"));
  if (!ok) return { attempt: prev.attempt + 1, errors: { _form: "notFound" } };
  refresh();
  return { attempt: prev.attempt + 1, saved: true };
}
