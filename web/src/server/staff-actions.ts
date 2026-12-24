"use server";
// Form actions for "Xodimlar va rollar" (Stage 4 E2). Thin: the actor comes from the
// session (2FA required), FormData becomes a plain object, the staff service checks
// that the actor is the superadmin and validates.
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { SECTIONS, canManageStaff } from "@/lib/permissions";
import { isLocale, type Locale } from "@/lib/routing";
import { getStaffSession } from "./auth";
import type { FormState } from "./catalog-actions";
import { SMS_LIMITS, saveSmsLimits } from "./settings";
import * as staff from "./staff";
import { verifyStepUp } from "./step-up";

const str = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v : undefined;
};

const localeOf = (fd: FormData): Locale => {
  const l = str(fd, "locale");
  return isLocale(l) ? l : "uz";
};

/**
 * Who may open what is decided here, so every change needs the superadmin's fresh
 * 2FA code (developer, 2026-12-23): a stolen session alone cannot make a new admin.
 */
async function actor(prev: FormState, fd: FormData, values?: Record<string, unknown>): Promise<staff.Actor | FormState> {
  const s = await getStaffSession("admin");
  const no = (errors: FormState["errors"]): FormState => ({ errors, values, attempt: prev.attempt + 1 });
  if (!s) return no({ _form: "unauthorized" });
  if (!canManageStaff(s.access)) return no({ _form: "forbidden" });
  const step = await verifyStepUp("admin", s.userId, str(fd, "code"));
  return step === "ok" ? { userId: s.userId, access: s.access } : no({ code: step });
}
const isActor = (x: staff.Actor | FormState): x is staff.Actor => "access" in x;

function roleFields(fd: FormData) {
  return {
    name: { uz: str(fd, "name.uz"), cy: str(fd, "name.cy"), ru: str(fd, "name.ru") },
    sections: Object.fromEntries(SECTIONS.map((s) => [s, str(fd, `sections.${s}`) ?? "none"])),
  };
}

function done(prev: FormState, result: staff.ActionResult, values?: Record<string, unknown>): FormState {
  if (!result.ok) return { errors: result.errors, values, attempt: prev.attempt + 1 };
  refresh();
  return { saved: true, attempt: prev.attempt + 1 };
}

export async function createRoleAction(prev: FormState, fd: FormData): Promise<FormState> {
  const values = roleFields(fd);
  const who = await actor(prev, fd, values);
  if (!isActor(who)) return who;
  const result = await staff.createRole(who, values);
  if (!result.ok) return done(prev, result, values);
  redirect(`/${localeOf(fd)}/staff/roles/${result.id}?created=1`);
}

export async function updateRoleAction(prev: FormState, fd: FormData): Promise<FormState> {
  const values = roleFields(fd);
  const who = await actor(prev, fd, values);
  if (!isActor(who)) return who;
  return done(prev, await staff.updateRole(who, str(fd, "id") ?? "", values), values);
}

export async function deleteRoleAction(prev: FormState, fd: FormData): Promise<FormState> {
  const who = await actor(prev, fd);
  if (!isActor(who)) return who;
  const result = await staff.deleteRole(who, str(fd, "id") ?? "");
  if (!result.ok) return done(prev, result);
  redirect(`/${localeOf(fd)}/staff`);
}

export async function setStaffRoleAction(prev: FormState, fd: FormData): Promise<FormState> {
  const who = await actor(prev, fd);
  if (!isActor(who)) return who;
  return done(prev, await staff.setStaffRole(who, str(fd, "userId"), str(fd, "roleId")));
}

export async function setStaffDisabledAction(prev: FormState, fd: FormData): Promise<FormState> {
  const who = await actor(prev, fd);
  if (!isActor(who)) return who;
  return done(prev, await staff.setStaffDisabled(who, str(fd, "userId"), str(fd, "disabled") === "1"));
}

/** SMS sign-in limits (1.1.0, #37). */
export async function saveSmsLimitsAction(prev: FormState, fd: FormData): Promise<FormState> {
  const values = Object.fromEntries(Object.keys(SMS_LIMITS).map((k) => [k, str(fd, k)]));
  const who = await actor(prev, fd, values);
  if (!isActor(who)) return who;
  const r = await saveSmsLimits(who, values);
  if (!r.ok) return { errors: r.errors, values, attempt: prev.attempt + 1 };
  refresh();
  return { saved: true, attempt: prev.attempt + 1 };
}
