"use server";
// Form actions for promo messages (1.4.0; F33): the store, the mall, the customer.
import { refresh } from "next/cache";
import type { FieldErrors } from "@/lib/catalog";
import { getStaffSession } from "./auth";
import * as campaigns from "./campaigns";
import { getCustomer } from "./customer-auth";
import { takeToken } from "./rate-limit";
import { verifyStepUp } from "./step-up";
import { getTenant } from "./tenant";

export type CampaignFormState = { attempt: number; saved?: boolean; recipients?: number; errors?: FieldErrors; body?: string };

const str = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
};

function done(prev: CampaignFormState, r: campaigns.CampaignResult, body?: string): CampaignFormState {
  if (!r.ok) return { attempt: prev.attempt + 1, errors: r.errors, body };
  refresh();
  return { attempt: prev.attempt + 1, saved: true, recipients: r.recipients };
}

export async function createCampaignAction(prev: CampaignFormState, fd: FormData): Promise<CampaignFormState> {
  const t = await getTenant();
  const a = t ? campaigns.campaignActor(t) : null;
  if (!a) return { attempt: prev.attempt + 1, errors: { _form: "forbidden" } };
  if (!takeToken(`campaign:${a.storeId}`, 10, 600_000)) return { attempt: prev.attempt + 1, errors: { _form: "tooMany" } };
  return done(prev, await campaigns.createCampaign(a, str(fd, "body")), str(fd, "body"));
}

async function mall() {
  const s = await getStaffSession("admin");
  return s ? { userId: s.userId, access: s.access } : null;
}

export async function decideCampaignAction(prev: CampaignFormState, fd: FormData): Promise<CampaignFormState> {
  const a = await mall();
  if (!a) return { attempt: prev.attempt + 1, errors: { _form: "forbidden" } };
  return done(prev, await campaigns.decideCampaign(a, str(fd, "id"), str(fd, "decision") === "approve", str(fd, "note")));
}

export async function mallCampaignAction(prev: CampaignFormState, fd: FormData): Promise<CampaignFormState> {
  const a = await mall();
  if (!a) return { attempt: prev.attempt + 1, errors: { _form: "forbidden" } };
  const text = campaigns.parseBody(str(fd, "body"));
  if (!text.ok) return { attempt: prev.attempt + 1, errors: { body: text.error }, body: str(fd, "body") };
  // It may send thousands of paid SMS at once.
  const step = await verifyStepUp("admin", a.userId, str(fd, "code"));
  if (step !== "ok") return { attempt: prev.attempt + 1, errors: { code: step }, body: str(fd, "body") };
  return done(prev, await campaigns.createMallCampaign(a, text.body), text.body);
}

/** The switch on "Xaridlarim". */
export async function promoSubscribeAction(fd: FormData): Promise<void> {
  const c = await getCustomer();
  if (!c || !takeToken(`promo-sub:${c.id}`, 20, 600_000)) return;
  await campaigns.setPromoSubscribed(c.id, str(fd, "on") === "1");
  refresh();
}

/** The link in a message: works without signing in, but only after a press (link previews must not unsubscribe). */
export async function unsubscribeAction(prev: { done: boolean; bad?: boolean }, fd: FormData): Promise<{ done: boolean; bad?: boolean }> {
  // No limit per address: many phones share one operator address, and leaving must always
  // work. The 72-bit signature is checked before anything touches the database.
  const id = campaigns.readUnsubscribeToken(str(fd, "token"));
  if (!id) return { done: false, bad: true };
  await campaigns.setPromoSubscribed(id, false);
  return { done: true };
}
