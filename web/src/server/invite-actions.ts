"use server";
// Form actions for staff invitations (Stage 4 E3). Creating and revoking: the
// superadmin's session. Accepting: no session; limited per client IP and per link.
import { refresh } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { FieldErrors } from "@/lib/catalog";
import { canManageStaff } from "@/lib/permissions";
import { isLocale, type Locale } from "@/lib/routing";
import { getStaffSession } from "./auth";
import * as invitations from "./invitations";
import { clientIp, takeToken } from "./rate-limit";
import { verifyStepUp } from "./step-up";

const str = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v : undefined;
};

const localeOf = (fd: FormData): Locale => {
  const l = str(fd, "locale");
  return isLocale(l) ? l : "uz";
};

export type InviteFormState = {
  errors?: FieldErrors;
  values?: Record<string, unknown>;
  /** The one-time link, shown once right after creating it. */
  link?: string;
  email?: string;
  attempt: number;
};

/** Creates an invitation; the link is built on the admin origin and returned once. */
export async function createInvitationAction(prev: InviteFormState, fd: FormData): Promise<InviteFormState> {
  const attempt = prev.attempt + 1;
  const s = await getStaffSession("admin");
  if (!s) return { errors: { _form: "unauthorized" }, attempt };
  const values = { email: str(fd, "email"), name: str(fd, "name"), roleId: str(fd, "roleId") };
  if (!canManageStaff(s.access)) return { errors: { _form: "forbidden" }, attempt };
  // An invitation makes a new admin: the same 2FA code as a role change.
  const step = await verifyStepUp("admin", s.userId, str(fd, "code"));
  if (step !== "ok") return { errors: { code: step }, values, attempt };
  const res = await invitations.createInvitation({ userId: s.userId, access: s.access }, values);
  if (!res.ok) return { errors: res.errors, values, attempt };
  const origin = process.env.ADMIN_ORIGIN;
  if (!origin) throw new Error("ADMIN_ORIGIN is not set");
  refresh();
  return { link: `${origin}/${localeOf(fd)}/invite/${res.token}`, email: values.email?.trim().toLowerCase(), attempt };
}

export async function revokeInvitationAction(prev: InviteFormState, fd: FormData): Promise<InviteFormState> {
  const attempt = prev.attempt + 1;
  const s = await getStaffSession("admin");
  if (!s) return { errors: { _form: "unauthorized" }, attempt };
  const res = await invitations.revokeInvitation({ userId: s.userId, access: s.access }, str(fd, "id"));
  if (!res.ok) return { errors: res.errors, attempt };
  refresh();
  return { attempt };
}

/** Same header as Better Auth's limiter (auth-options.ts); the proxy must set it (DEPLOY). */
async function requestIp(): Promise<string> {
  const h = await headers();
  return clientIp(h);
}

/** 10 tries per IP and 5 per link in 10 minutes: enough for typos, not for guessing. */
export async function acceptInvitationAction(prev: InviteFormState, fd: FormData): Promise<InviteFormState> {
  const attempt = prev.attempt + 1;
  const token = str(fd, "token") ?? "";
  const ip = await requestIp();
  if (!takeToken(`invite-ip:${ip}`, 10, 10 * 60_000) || !takeToken(`invite-link:${token.slice(0, 16)}`, 5, 10 * 60_000)) {
    return { errors: { _form: "tooMany" }, attempt };
  }
  const res = await invitations.acceptInvitation(token, str(fd, "password"), str(fd, "confirm"));
  if (!res.ok) return { errors: res.errors, attempt };
  redirect(`/${localeOf(fd)}/login?invited=1`);
}
