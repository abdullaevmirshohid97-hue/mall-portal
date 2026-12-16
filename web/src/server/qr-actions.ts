"use server";
// Form actions for QR points (F19). Thin: the session says who asks, the service
// checks the "map" section, validates and audits.
import { refresh } from "next/cache";
import type { FieldErrors } from "@/lib/catalog";
import { getStaffSession } from "./auth";
import * as qr from "./qr";

export type QrFormState = { errors?: FieldErrors; saved?: boolean; id?: string; values?: Record<string, unknown>; attempt: number };

const str = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v : undefined;
};

function fields(fd: FormData) {
  return {
    code: str(fd, "code") ?? "",
    zoneKey: str(fd, "zoneKey") ?? "",
    label: { uz: str(fd, "label.uz") ?? "", cy: str(fd, "label.cy") ?? "", ru: str(fd, "label.ru") ?? "" },
    target: str(fd, "target") ?? "site",
  };
}

async function staff() {
  const s = await getStaffSession("admin");
  return s ? { userId: s.userId, access: s.access } : null;
}

function answer(prev: QrFormState, r: qr.QrResult, values: Record<string, unknown>): QrFormState {
  if (!r.ok) return { errors: r.errors, values, attempt: prev.attempt + 1 };
  refresh();
  return { saved: true, id: r.id, attempt: prev.attempt + 1 };
}

export async function createQrPointAction(prev: QrFormState, fd: FormData): Promise<QrFormState> {
  const a = await staff();
  if (!a) return { errors: { _form: "unauthorized" }, attempt: prev.attempt + 1 };
  const values = fields(fd);
  return answer(prev, await qr.createQrPoint(a, values), values);
}

export async function updateQrPointAction(prev: QrFormState, fd: FormData): Promise<QrFormState> {
  const a = await staff();
  if (!a) return { errors: { _form: "unauthorized" }, attempt: prev.attempt + 1 };
  const values = fields(fd);
  return answer(prev, await qr.updateQrPoint(a, str(fd, "id"), values), values);
}

export async function setQrPointActiveAction(id: unknown, active: boolean): Promise<{ ok: boolean; error?: string }> {
  const a = await staff();
  if (!a) return { ok: false, error: "unauthorized" };
  const r = await qr.setQrPointActive(a, id, active === true);
  if (r.ok) refresh();
  return r.ok ? { ok: true } : { ok: false, error: Object.values(r.errors)[0] };
}
