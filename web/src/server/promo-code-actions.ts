"use server";
// Form actions for promo codes (F27). Thin: who is asking comes from the session,
// the service checks the switch or role, validates and audits.
import { refresh } from "next/cache";
import type { FieldErrors } from "@/lib/catalog";
import { getStaffSession } from "./auth";
import * as codes from "./promo-codes";
import { takeToken } from "./rate-limit";
import { getTenant } from "./tenant";

export type CodeFormState = { errors?: FieldErrors; saved?: boolean; values?: Record<string, unknown>; attempt: number };

export type TillState = {
  attempt: number;
  error?: string;
  /** "checked": only looked at; "used": a use was recorded. */
  done?: "checked" | "used";
  check?: Extract<codes.CodeCheck, { ok: true }>;
  discountUzs?: number | null;
  values?: { code: string; order: string };
};

/** A till may check or use a code 60 times in 10 minutes: enough for a queue, too few to guess codes. */
const TILL_TRIES_PER_10_MIN = 60;

const str = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v : undefined;
};

function fields(fd: FormData) {
  return {
    code: str(fd, "code") ?? "",
    kind: str(fd, "kind") ?? "",
    value: str(fd, "value") ?? "",
    from: str(fd, "from") ?? "",
    to: str(fd, "to") ?? "",
    maxUses: str(fd, "maxUses") ?? "",
    promotionId: str(fd, "promotionId") ?? "",
  };
}

async function tenant() {
  const t = await getTenant();
  return t ? codes.codeActor(t) : null;
}

async function staff() {
  const s = await getStaffSession("admin");
  return s ? { userId: s.userId, access: s.access } : null;
}

function answer(prev: CodeFormState, r: codes.CodeResult, values: Record<string, unknown>): CodeFormState {
  if (!r.ok) return { errors: r.errors, values, attempt: prev.attempt + 1 };
  refresh();
  return { saved: true, attempt: prev.attempt + 1 };
}

export async function createStoreCodeAction(prev: CodeFormState, fd: FormData): Promise<CodeFormState> {
  const a = await tenant();
  if (!a) return { errors: { _form: "unauthorized" }, attempt: prev.attempt + 1 };
  const values = fields(fd);
  return answer(prev, await codes.createStoreCode(a, values), values);
}

export async function createMallCodeAction(prev: CodeFormState, fd: FormData): Promise<CodeFormState> {
  const a = await staff();
  if (!a) return { errors: { _form: "unauthorized" }, attempt: prev.attempt + 1 };
  const values = fields(fd);
  return answer(prev, await codes.createMallCode(a, values), values);
}

export async function setStoreCodeActiveAction(id: unknown, active: boolean): Promise<{ ok: boolean; error?: string }> {
  const a = await tenant();
  if (!a) return { ok: false, error: "unauthorized" };
  const r = await codes.setStoreCodeActive(a, id, active === true);
  if (r.ok) refresh();
  return r.ok ? { ok: true } : { ok: false, error: Object.values(r.errors)[0] };
}

export async function setCodeActiveAction(id: unknown, active: boolean): Promise<{ ok: boolean; error?: string }> {
  const a = await staff();
  if (!a) return { ok: false, error: "unauthorized" };
  const r = await codes.setCodeActive(a, id, active === true);
  if (r.ok) refresh();
  return r.ok ? { ok: true } : { ok: false, error: Object.values(r.errors)[0] };
}

/** The till box in the cabinet: "check" shows the discount, "use" records it. */
export async function tillAction(prev: TillState, fd: FormData): Promise<TillState> {
  const attempt = prev.attempt + 1;
  const a = await tenant();
  if (!a) return { error: "unauthorized", attempt };
  const values = { code: str(fd, "code") ?? "", order: str(fd, "order") ?? "" };
  if (!takeToken(`promo-till:${a.userId}`, TILL_TRIES_PER_10_MIN, 10 * 60_000)) return { error: "tooMany", values, attempt };
  if (str(fd, "intent") === "use") {
    const r = await codes.redeemCode(a, values.code, values.order);
    if (!r.ok) return { error: r.error, values, attempt };
    refresh();
    return { done: "used", discountUzs: r.discountUzs, values: { code: "", order: "" }, attempt };
  }
  const c = await codes.checkCode(a, values.code, values.order);
  if (!c.ok) return { error: c.error, values, attempt };
  return { done: "checked", check: c, values, attempt };
}
