"use server";
// Server actions for the map editor. Thin: read the admin session (2FA required),
// then call the map service, which checks the role and validates the document.
import { refresh } from "next/cache";
import { getStaffSession } from "./auth";
import * as map from "./map";

async function actor(): Promise<map.Actor | null> {
  const s = await getStaffSession("admin");
  return s ? { userId: s.userId, access: s.access } : null;
}

const NO_SESSION = { ok: false as const, error: "forbidden" as const };

export async function openDraftAction(fromId?: string) {
  const who = await actor();
  if (!who) return NO_SESSION;
  if (fromId !== undefined && typeof fromId !== "string") return { ok: false as const, error: "notFound" as const };
  const res = await map.openDraft(who, fromId);
  if (res.ok) refresh();
  return res;
}

export async function saveDraftAction(id: string, revision: number, doc: unknown) {
  const who = await actor();
  if (!who) return NO_SESSION;
  return map.saveDraft(who, id, revision, doc);
}

export async function checkDraftAction(id: string) {
  const who = await actor();
  if (!who) return NO_SESSION;
  return map.checkDraft(who, id);
}

export async function publishDraftAction(id: string, revision: number, note: string) {
  const who = await actor();
  if (!who) return NO_SESSION;
  const res = await map.publishDraft(who, id, revision, typeof note === "string" ? note : "");
  if (res.ok) refresh();
  return res;
}
