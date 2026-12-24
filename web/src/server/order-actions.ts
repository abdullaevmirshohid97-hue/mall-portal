"use server";
// Form actions for site customers (sign-in, cart, orders) and for the store's
// "Buyurtmalar" (Stage 10). The customer and the store come from the session only.
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import type { FieldErrors } from "@/lib/catalog";
import { isLocale } from "@/lib/routing";
import { getCustomer, requestIp, requestOtp, setSiteCookie, signOutCustomer, verifyOtp } from "./customer-auth";
import * as orders from "./orders";
import { takeToken } from "./rate-limit";
import { getTenant } from "./tenant";

export type SiteFormState = { attempt: number; saved?: boolean; step?: "code"; phone?: string; errors?: FieldErrors; values?: Record<string, string> };

const str = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
};
const localeOf = (fd: FormData) => {
  const l = str(fd, "locale");
  return isLocale(l) ? l : "uz";
};
/** Only our own paths after sign-in: never an outside address. */
const safeNext = (raw: string, locale: string) => (/^\/(uz|cy|ru)\/[a-z0-9/_-]*$/i.test(raw) && !raw.startsWith("//") ? raw : `/${locale}/orders`);

export async function requestOtpAction(prev: SiteFormState, fd: FormData): Promise<SiteFormState> {
  const { ip } = await requestIp();
  if (!takeToken(`otp-ip:${ip}`, 5, 60_000)) return { attempt: prev.attempt + 1, errors: { phone: "tooMany" }, values: { phone: str(fd, "phone") } };
  if (str(fd, "consent") !== "on") return { attempt: prev.attempt + 1, errors: { consent: "consent" }, values: { phone: str(fd, "phone") } };
  const r = await requestOtp(str(fd, "phone"), ip, localeOf(fd));
  if (!r.ok) return { attempt: prev.attempt + 1, errors: { phone: r.error }, values: { phone: str(fd, "phone") } };
  return { attempt: prev.attempt + 1, step: "code", phone: r.phone };
}

export async function verifyOtpAction(prev: SiteFormState, fd: FormData): Promise<SiteFormState> {
  const { ip, userAgent } = await requestIp();
  if (!takeToken(`otp-verify:${ip}`, 20, 60_000)) return { ...prev, attempt: prev.attempt + 1, errors: { code: "tooMany" } };
  const r = await verifyOtp(str(fd, "phone"), str(fd, "code"), ip, userAgent);
  if (!r.ok) return { attempt: prev.attempt + 1, step: "code", phone: str(fd, "phone"), errors: { code: r.error } };
  await setSiteCookie(r.token!);
  redirect(safeNext(str(fd, "next"), localeOf(fd)));
}

export async function signOutAction(fd: FormData): Promise<void> {
  await signOutCustomer();
  redirect(`/${localeOf(fd)}`);
}

/** The cart priced by the server (no sign-in needed to look). */
export async function quoteAction(lines: unknown, promo: unknown) {
  const { ip } = await requestIp();
  if (!takeToken(`quote:${ip}`, 60, 60_000)) return { ok: false as const, error: "busy" as const };
  return orders.quoteCart(lines, promo);
}

export async function placeOrderAction(prev: SiteFormState, fd: FormData): Promise<SiteFormState> {
  const c = await getCustomer();
  const values = Object.fromEntries(["name", "phone", "fulfilment", "address", "payMode", "provider", "note", "promoCode"].map((k) => [k, str(fd, k)]));
  if (!c) return { attempt: prev.attempt + 1, errors: { _form: "signIn" }, values };
  if (!takeToken(`order:${c.id}`, 10, 3_600_000)) return { attempt: prev.attempt + 1, errors: { _form: "tooManyOrders" }, values };
  let lines: unknown;
  try {
    lines = JSON.parse(str(fd, "cart").slice(0, 8000));
  } catch {
    return { attempt: prev.attempt + 1, errors: { _form: "empty" }, values };
  }
  const r = await orders.placeOrder(c, lines, values);
  if (!r.ok) return { attempt: prev.attempt + 1, errors: r.errors, values };
  // Online payment: straight on to the provider; if that fails the order page offers "Pay" again.
  if (values.payMode === "online") {
    const pay = await orders.startOrderPayment(c, r.number, localeOf(fd));
    if (pay.ok && pay.url) redirect(pay.url);
  }
  redirect(`/${localeOf(fd)}/orders/${r.number}?placed=1`);
}

export async function payOrderAction(prev: SiteFormState, fd: FormData): Promise<SiteFormState> {
  const c = await getCustomer();
  if (!c) return { attempt: prev.attempt + 1, errors: { _form: "signIn" } };
  if (!takeToken(`pay:${c.id}`, 10, 600_000)) return { attempt: prev.attempt + 1, errors: { _form: "tooManyOrders" } };
  const r = await orders.startOrderPayment(c, str(fd, "number"), localeOf(fd));
  if (!r.ok) return { attempt: prev.attempt + 1, errors: r.errors };
  redirect(r.url!);
}

export async function cancelMyOrderAction(prev: SiteFormState, fd: FormData): Promise<SiteFormState> {
  const c = await getCustomer();
  if (!c) return { attempt: prev.attempt + 1, errors: { _form: "signIn" } };
  const r = await orders.cancelByCustomer(c, str(fd, "number"));
  if (!r.ok) return { attempt: prev.attempt + 1, errors: r.errors };
  refresh();
  return { attempt: prev.attempt + 1, saved: true };
}

// ------------------------------------------------------------------ cabinet

async function storeActor() {
  const t = await getTenant();
  return t ? orders.orderActor(t) : null;
}

async function storeRun(prev: SiteFormState, work: (a: orders.OrderActor) => Promise<orders.OrderResult>): Promise<SiteFormState> {
  const a = await storeActor();
  if (!a) return { attempt: prev.attempt + 1, errors: { _form: "unauthorized" } };
  if (!takeToken(`orders:${a.userId}`, 60, 60_000)) return { attempt: prev.attempt + 1, errors: { _form: "tooManyRequests" } };
  const r = await work(a);
  if (!r.ok) return { attempt: prev.attempt + 1, errors: r.errors };
  refresh();
  return { attempt: prev.attempt + 1, saved: true };
}

export async function markReadyAction(prev: SiteFormState, fd: FormData): Promise<SiteFormState> {
  return storeRun(prev, (a) => orders.markReady(a, str(fd, "id")));
}

export async function orderStepAction(prev: SiteFormState, fd: FormData): Promise<SiteFormState> {
  return storeRun(prev, (a) => orders.advanceStep(a, str(fd, "id")));
}

const ORDER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export async function handOverAction(prev: SiteFormState, fd: FormData): Promise<SiteFormState> {
  // 5 code tries per order in 10 minutes: the 6 digits cannot be guessed at the counter.
  // The id is lower-cased first, so "ABC…" and "abc…" share one bucket (S18 review).
  const id = str(fd, "id").toLowerCase();
  if (!ORDER_ID.test(id)) return { attempt: prev.attempt + 1, errors: { _form: "notFound" } };
  if (!takeToken(`handover:${id}`, 5, 600_000)) return { attempt: prev.attempt + 1, errors: { code: "tooMany" } };
  return storeRun(prev, async (a) => {
    // And a ceiling per store, whatever the order.
    if (!takeToken(`handover-store:${a.storeId}`, 100, 600_000)) return { ok: false, errors: { code: "tooMany" } };
    return orders.handOver(a, id, str(fd, "code"), str(fd, "method"));
  });
}

export async function cancelOrderAction(prev: SiteFormState, fd: FormData): Promise<SiteFormState> {
  return storeRun(prev, (a) => orders.cancelByStore(a, str(fd, "id"), str(fd, "reason")));
}

/** Polled by the cabinet every 20 s for the sound alert. */
export async function orderPulseAction(): Promise<{ waiting: number; newest: string | null } | null> {
  const a = await storeActor();
  return a ? orders.storeOrderPulse(a) : null;
}
