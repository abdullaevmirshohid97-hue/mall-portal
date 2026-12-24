"use server";
// Till and staff actions (Stage 13). Thin: the store comes from the cabinet
// session only; the PIN, limits and money are checked in server/till.ts and
// again in the database.
import { refresh } from "next/cache";
import type { FieldErrors } from "@/lib/catalog";
import { ROLE_FLAGS } from "@/lib/till";
import { reserveToken, takeToken } from "./rate-limit";
import { verifyStepUp } from "./step-up";
import { getTenant } from "./tenant";
import * as till from "./till";

export type TillFormState = { attempt: number; saved?: boolean; errors?: FieldErrors };

const str = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
};
const FORBIDDEN = { ok: false, errors: { _form: "forbidden" } } as const;
const TOO_MANY = { ok: false, errors: { _form: "tooMany" } } as const;

async function actor() {
  const t = await getTenant();
  return t ? till.tillActor(t) : null;
}

// ------------------------------------------------------------------ the till screen

export async function tillSearchAction(q: string): Promise<till.TillItem[]> {
  const a = await actor();
  if (!a?.enabled) return [];
  if (!takeToken(`till-search:${a.storeId}`, 120, 60_000)) return [];
  return till.tillSearch(a, q);
}

export async function tillSellAction(input: unknown): Promise<till.TillResult> {
  const a = await actor();
  if (!a?.enabled) return FORBIDDEN;
  // A busy counter sells a lot; this only stops a script or a stuck key.
  if (!takeToken(`till-sell:${a.storeId}`, 60, 60_000)) return TOO_MANY;
  // Customer codes are 8 digits for 5 minutes: 20 WRONG ones per store in 10 minutes cannot
  // guess one. Each try holds a place while it runs, so a burst cannot pass 20 either;
  // honest sales give theirs back. An error keeps it: nobody knows what was tried.
  const withCode = Boolean((input as { customerCode?: unknown } | null)?.customerCode);
  const place = withCode ? reserveToken(`till-customer:${a.storeId}`, 20, 600_000) : null;
  if (withCode && !place) return TOO_MANY;
  const r = await till.tillSell(a, input);
  if (r.ok || !r.errors.customerCode) place?.giveBack();
  if (r.ok) refresh();
  return r;
}

export async function tillReceiptAction(seq: string) {
  const a = await actor();
  if (!a?.enabled) return null;
  if (!takeToken(`till-receipt:${a.storeId}`, 60, 60_000)) return null;
  return till.tillReceipt(a, seq);
}

export async function tillReturnAction(input: { seq: string; staffId: string; pin: string; reason: string; note: string; restock: boolean; qty: Record<string, number>; serials: string[] }): Promise<till.TillResult> {
  const a = await actor();
  if (!a?.enabled) return FORBIDDEN;
  if (!takeToken(`till-return:${a.storeId}`, 20, 600_000)) return TOO_MANY;
  const r = await till.tillReturn(a, input);
  if (r.ok) refresh();
  return r;
}

// ------------------------------------------------------------------ staff page (forms)

const done = (prev: TillFormState, r: till.TillResult): TillFormState => {
  if (r.ok) refresh();
  return r.ok ? { attempt: prev.attempt + 1, saved: true } : { attempt: prev.attempt + 1, errors: r.errors };
};
const staffFrom = (fd: FormData) => ({
  name: str(fd, "name"),
  phone: str(fd, "phone"),
  roleId: str(fd, "roleId"),
  payType: str(fd, "payType"),
  baseSalaryUzs: str(fd, "baseSalaryUzs") || "0",
  kpiPercent: str(fd, "kpiPercent") || "0",
  planUzs: str(fd, "planUzs"),
  bonusUzs: str(fd, "bonusUzs") || "0",
});

/**
 * Staff, pay and role changes need the owner's 2FA code (S18 review): the till
 * runs in the owner's cabinet session, so whoever stands at the till must not
 * be able to raise their own KPI or reset a colleague's PIN.
 */
async function owner(prev: TillFormState, fd: FormData): Promise<till.TillActor | TillFormState> {
  const a = await actor();
  if (!a) return { attempt: prev.attempt + 1, errors: { _form: "forbidden" } };
  if (!takeToken(`staff-edit:${a.storeId}`, 30, 600_000)) return { attempt: prev.attempt + 1, errors: { _form: "tooMany" } };
  const step = await verifyStepUp("cabinet", a.userId, str(fd, "code"));
  if (step !== "ok") return { attempt: prev.attempt + 1, errors: { code: step } };
  return a;
}
const isActor = (x: till.TillActor | TillFormState): x is till.TillActor => "storeId" in x;

export async function saveRoleAction(prev: TillFormState, fd: FormData): Promise<TillFormState> {
  const a = await owner(prev, fd);
  if (!isActor(a)) return a;
  const flags = Object.fromEntries(ROLE_FLAGS.map((f) => [f, str(fd, f)]));
  return done(prev, await till.saveRole(a, str(fd, "id"), { name: str(fd, "name"), discountLimitPct: str(fd, "discountLimitPct") || "0", flags }));
}

export async function addStaffAction(prev: TillFormState, fd: FormData): Promise<TillFormState> {
  const a = await owner(prev, fd);
  if (!isActor(a)) return a;
  return done(prev, await till.addStaff(a, staffFrom(fd), str(fd, "pin")));
}

export async function updateStaffAction(prev: TillFormState, fd: FormData): Promise<TillFormState> {
  const a = await owner(prev, fd);
  if (!isActor(a)) return a;
  return done(prev, await till.updateStaff(a, str(fd, "id"), staffFrom(fd), Object.fromEntries([...fd].flatMap(([k, v]) => (k.startsWith("cat.") && typeof v === "string" ? [[k.slice(4), v]] : [])))));
}

export async function setStaffActiveAction(prev: TillFormState, fd: FormData): Promise<TillFormState> {
  const a = await owner(prev, fd);
  if (!isActor(a)) return a;
  return done(prev, await till.setStaffActive(a, str(fd, "id"), str(fd, "active") === "1"));
}

export async function resetPinAction(prev: TillFormState, fd: FormData): Promise<TillFormState> {
  const a = await owner(prev, fd);
  if (!isActor(a)) return a;
  return done(prev, await till.resetPin(a, str(fd, "id"), str(fd, "pin")));
}
