"use server";
// Form actions for "Xodimlar va rollar" (Stage 4 E2). Thin: the actor comes from the
// session (2FA required), FormData becomes a plain object, the staff service checks
// that the actor is the superadmin and validates.
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { SECTIONS } from "@/lib/permissions";
import { isLocale, type Locale } from "@/lib/routing";
import { getStaffSession } from "./auth";
import type { FormState } from "./catalog-actions";
import * as staff from "./staff";

const str = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v : undefined;
};

const localeOf = (fd: FormData): Locale => {
  const l = str(fd, "locale");
  return isLocale(l) ? l : "uz";
};

async function actor(): Promise<staff.Actor | null> {
  const s = await getStaffSession("admin");
  return s ? { userId: s.userId, access: s.access } : null;
}

const UNAUTHORIZED = (prev: FormState): FormState => ({ errors: { _form: "unauthorized" }, attempt: prev.attempt + 1 });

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
  const who = await actor();
  if (!who) return UNAUTHORIZED(prev);
  const values = roleFields(fd);
  const result = await staff.createRole(who, values);
  if (!result.ok) return done(prev, result, values);
  redirect(`/${localeOf(fd)}/staff/roles/${result.id}?created=1`);
}

export async function updateRoleAction(prev: FormState, fd: FormData): Promise<FormState> {
  const who = await actor();
  if (!who) return UNAUTHORIZED(prev);
  const values = roleFields(fd);
  return done(prev, await staff.updateRole(who, str(fd, "id") ?? "", values), values);
}

export async function deleteRoleAction(prev: FormState, fd: FormData): Promise<FormState> {
  const who = await actor();
  if (!who) return UNAUTHORIZED(prev);
  const result = await staff.deleteRole(who, str(fd, "id") ?? "");
  if (!result.ok) return done(prev, result);
  redirect(`/${localeOf(fd)}/staff`);
}

export async function setStaffRoleAction(prev: FormState, fd: FormData): Promise<FormState> {
  const who = await actor();
  if (!who) return UNAUTHORIZED(prev);
  return done(prev, await staff.setStaffRole(who, str(fd, "userId"), str(fd, "roleId")));
}

export async function setStaffDisabledAction(prev: FormState, fd: FormData): Promise<FormState> {
  const who = await actor();
  if (!who) return UNAUTHORIZED(prev);
  return done(prev, await staff.setStaffDisabled(who, str(fd, "userId"), str(fd, "disabled") === "1"));
}
