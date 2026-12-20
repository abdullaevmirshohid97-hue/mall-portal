"use server";
// Admin actions for the review queue (F9). Thin: the actor comes from the
// admin session (2FA), the moderation service checks the role and audits.
import { refresh } from "next/cache";
import type { FieldErrors } from "@/lib/catalog";
import type { PublishGap } from "@/lib/products";
import { getStaffSession } from "./auth";
import * as moderation from "./moderation";
import { approvePromotion, rejectPromotion } from "./promotions";
import { approveStorePhoto, rejectStorePhoto } from "./store-photos";

export type ReviewFormState = {
  errors?: FieldErrors;
  gaps?: PublishGap[];
  done?: "approved" | "rejected";
  attempt: number;
};

async function actor() {
  const s = await getStaffSession("admin");
  return s ? { userId: s.userId, access: s.access } : null;
}

const str = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v : undefined;
};

export async function reviewAction(prev: ReviewFormState, fd: FormData): Promise<ReviewFormState> {
  const attempt = prev.attempt + 1;
  const who = await actor();
  if (!who) return { errors: { _form: "unauthorized" }, attempt };
  const id = str(fd, "id");
  const decision = str(fd, "decision");
  // Store interior photos (F51): same form, no "seen" (a photo's file never changes).
  if (str(fd, "kind") === "photo") {
    const r =
      decision === "approve"
        ? await approveStorePhoto(who, id)
        : decision === "reject"
          ? await rejectStorePhoto(who, id, str(fd, "note"))
          : ({ ok: false, errors: { _form: "invalid" } } as const);
    if (!r.ok) return { errors: r.errors, attempt };
    refresh();
    return { done: decision === "approve" ? "approved" : "rejected", attempt };
  }
  // Store promotions (F6): "seen" guards against a change made while the reviewer looked.
  if (str(fd, "kind") === "promotion") {
    const r =
      decision === "approve"
        ? await approvePromotion(who, id, str(fd, "seen"))
        : decision === "reject"
          ? await rejectPromotion(who, id, str(fd, "note"), str(fd, "seen"))
          : ({ ok: false, errors: { _form: "invalid" } } as const);
    if (!r.ok) return { errors: r.errors, attempt };
    refresh();
    return { done: decision === "approve" ? "approved" : "rejected", attempt };
  }
  const result =
    decision === "approve"
      ? await moderation.approveProduct(who, id, str(fd, "seen"))
      : decision === "reject"
        ? await moderation.rejectProduct(who, id, str(fd, "seen"), str(fd, "note"))
        : ({ ok: false, errors: { _form: "invalid" } } as const);
  if (!result.ok) return { errors: result.errors, gaps: "gaps" in result ? result.gaps : undefined, attempt };
  refresh();
  return { done: decision === "approve" ? "approved" : "rejected", attempt };
}
