// The till (POS), store staff and KPI (Stage 13; PRD F41, F42, F44). Pure:
// shared by the server, the till screen and the tests. Money and permissions
// are checked again on the server and in the database.
import { z } from "zod";
import type { FieldErrors, Parsed } from "./catalog";
import { HANDOVER_METHODS } from "./cart";
import { normalizeSerial } from "./stock";

/** Same rule as lib/orders normalizePhone (that module uses node:crypto, so it stays off the till screen). */
function normalizePhone(raw: string): string | null {
  const digits = raw.replace(/[\s()\-.]/g, "").replace(/^\+/, "");
  if (/^\d{9}$/.test(digits)) return `+998${digits}`;
  if (/^998\d{9}$/.test(digits)) return `+${digits}`;
  return null;
}

/** How a till sale is paid: cash, a card terminal (by card brand) or a QR. */
export const TILL_METHODS = HANDOVER_METHODS;
export type TillMethod = (typeof TILL_METHODS)[number];
/** Card brands go back through the terminal; cash and QR payments back in cash (ASSUMPTION #94). */
export const refundMethodFor = (m: string): "cash" | "terminal" => (["uzcard", "humo", "visa", "mastercard"].includes(m) ? "terminal" : "cash");

export const ROLE_KEYS = ["seller", "cashier", "stockkeeper", "manager"] as const;
export type RoleKey = (typeof ROLE_KEYS)[number];
export const ROLE_FLAGS = ["canSell", "canDiscount", "canChangePrice", "canSeeCost", "canReceive", "canCount", "canReturn", "canViewReports", "canManagePayroll"] as const;
export type RoleFlag = (typeof ROLE_FLAGS)[number];
export type RolePerms = Record<RoleFlag, boolean> & { discountLimitPct: number };

/** The four roles every store starts with (F44); the owner may change them or add more. */
export const DEFAULT_ROLES: Record<RoleKey, RolePerms> = {
  seller: { canSell: true, canDiscount: true, discountLimitPct: 5, canChangePrice: false, canSeeCost: false, canReceive: false, canCount: false, canReturn: false, canViewReports: false, canManagePayroll: false },
  cashier: { canSell: true, canDiscount: true, discountLimitPct: 10, canChangePrice: false, canSeeCost: false, canReceive: false, canCount: false, canReturn: true, canViewReports: false, canManagePayroll: false },
  stockkeeper: { canSell: false, canDiscount: false, discountLimitPct: 0, canChangePrice: false, canSeeCost: true, canReceive: true, canCount: true, canReturn: false, canViewReports: false, canManagePayroll: false },
  manager: { canSell: true, canDiscount: true, discountLimitPct: 30, canChangePrice: true, canSeeCost: true, canReceive: true, canCount: true, canReturn: true, canViewReports: true, canManagePayroll: true },
};

export const PAY_TYPES = ["fixed", "kpi", "both"] as const;
export type PayType = (typeof PAY_TYPES)[number];

export const PIN_MAX_FAILS = 5;
export const PIN_LOCK_MINUTES = 15;

/** 4–6 digits, not one digit repeated and not a straight run (1234, 4321). */
export function pinProblem(pin: string): "format" | "weak" | null {
  if (!/^\d{4,6}$/.test(pin)) return "format";
  const d = [...pin].map(Number);
  if (d.every((x) => x === d[0])) return "weak";
  const up = d.every((x, i) => i === 0 || x === (d[i - 1]! + 1) % 10);
  const down = d.every((x, i) => i === 0 || x === (d[i - 1]! + 9) % 10);
  return up || down ? "weak" : null;
}

/** "2.5" -> 250 hundredths of a percent; null if not 0..50 with at most 2 decimals. */
export function percentHundredths(raw: string | number): number | null {
  const s = String(raw).trim().replace(",", ".");
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(s)) return null;
  const v = Math.round(Number(s) * 100);
  return v >= 0 && v <= 5000 ? v : null;
}

/** The seller's KPI on a sale: floor(total × percent / 100), the same as the database check. */
export const kpiFor = (totalUzs: number, hundredths: number) => Math.floor((totalUzs * hundredths) / 10_000);

/**
 * The KPI of a sale whose lines have different percents (F42). The discount is
 * shared by the lines' prices; each percent group is rounded down and the last
 * group takes the rest of the total, so with one percent this equals kpiFor().
 */
export function kpiForLines(lines: readonly { lineUzs: number; hundredths: number }[], totalUzs: number): number {
  const groups = new Map<number, number>();
  for (const l of lines) groups.set(l.hundredths, (groups.get(l.hundredths) ?? 0) + l.lineUzs);
  const subtotal = lines.reduce((s, l) => s + l.lineUzs, 0);
  let left = totalUzs;
  let kpi = 0;
  const sorted = [...groups].sort((a, b) => b[0] - a[0]);
  sorted.forEach(([hundredths, uzs], i) => {
    const net = i === sorted.length - 1 ? left : Math.floor((totalUzs * uzs) / subtotal);
    left -= net;
    kpi += kpiFor(net, hundredths);
  });
  return kpi;
}

/** The till discount in so'm for a whole-percent discount. */
export const discountFor = (subtotalUzs: number, pct: number) => Math.floor((subtotalUzs * pct) / 100);

/** [start, end) of a month in Tashkent time (UTC+5, no daylight saving), as UTC instants. */
export function monthRange(month: string): { from: Date; to: Date } | null {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  return { from: new Date(Date.UTC(y, mo - 1, 1, -5)), to: new Date(Date.UTC(y, mo, 1, -5)) };
}

export function currentMonth(now = new Date()): string {
  const t = new Date(now.getTime() + 5 * 3_600_000);
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}`;
}

export type PayLine = { baseUzs: number; kpiUzs: number; bonusUzs: number; totalUzs: number; planMet: boolean };

/**
 * A month's pay (F42): fixed part, KPI (sales after discount minus returns,
 * already counted per sale), and the bonus when net sales reach the plan.
 */
export function payFor(staff: { payType: string; baseSalaryUzs: number; planUzs: number | null; bonusUzs: number }, netSalesUzs: number, kpiNetUzs: number): PayLine {
  const baseUzs = staff.payType === "kpi" ? 0 : staff.baseSalaryUzs;
  const kpiUzs = staff.payType === "fixed" ? 0 : Math.max(0, kpiNetUzs);
  const planMet = staff.planUzs !== null && netSalesUzs >= staff.planUzs;
  const bonusUzs = planMet ? staff.bonusUzs : 0;
  return { baseUzs, kpiUzs, bonusUzs, totalUzs: baseUzs + kpiUzs + bonusUzs, planMet };
}

// ------------------------------------------------------------------ input

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const saleShape = z.object({
  staffId: z.string().regex(UUID_RE, "staff"),
  pin: z.string().regex(/^\d{4,6}$/, "pin"),
  lines: z
    .array(z.object({ variantId: z.string().regex(UUID_RE, "invalid"), qty: z.number().int().min(1).max(10_000), serials: z.array(z.string().max(60)).max(100).optional() }))
    .min(1, "empty")
    .max(100, "invalid"),
  discountPct: z.number().int().min(0).max(90),
  method: z.enum(TILL_METHODS, "method"),
  /** The one-time code the customer shows on their phone (#94); empty = no customer. */
  customerCode: z.string().max(20).optional(),
  idemKey: z.string().regex(/^[A-Za-z0-9-]{8,80}$/, "invalid"),
});
export type TillSaleInput = Omit<z.infer<typeof saleShape>, "customerCode" | "lines"> & { customerCode: string | null; lines: { variantId: string; qty: number; serials: string[] }[] };

export function parseTillSale(raw: unknown): Parsed<TillSaleInput> {
  const r = saleShape.safeParse(raw);
  if (!r.success) return { ok: false, errors: firstErrors(r.error) };
  const { customerCode, ...rest } = r.data;
  // Same variant twice = one line.
  const merged = new Map<string, { qty: number; serials: string[] }>();
  for (const l of rest.lines) {
    const m = merged.get(l.variantId) ?? { qty: 0, serials: [] };
    m.qty += l.qty;
    for (const raw of l.serials ?? []) {
      const serial = normalizeSerial(raw);
      if (!serial || m.serials.includes(serial)) return { ok: false, errors: { serials: "serial" } };
      m.serials.push(serial);
    }
    merged.set(l.variantId, m);
  }
  if ([...merged.values()].some((m) => m.serials.length > m.qty)) return { ok: false, errors: { serials: "serial" } };
  const code = customerCode?.replace(/\s/g, "") || null;
  if (code && !/^\d{8}$/.test(code)) return { ok: false, errors: { customerCode: "customerCode" } };
  return { ok: true, value: { ...rest, lines: [...merged].map(([variantId, m]) => ({ variantId, ...m })), customerCode: code } };
}

function firstErrors(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const i of error.issues) {
    const key = String(i.path[0] ?? "_form");
    if (!out[key]) out[key] = ["staff", "pin", "empty", "method"].includes(i.message) ? i.message : "invalid";
  }
  return out;
}

const staffShape = z.object({
  name: z.string().trim().min(1, "required").max(80, "tooLong"),
  phone: z.string().trim().max(30).optional(),
  roleId: z.string().regex(UUID_RE, "required"),
  payType: z.enum(PAY_TYPES, "invalid"),
  baseSalaryUzs: z.coerce.number().int().min(0).max(1_000_000_000),
  kpiPercent: z.string(),
  planUzs: z.string().trim().optional(),
  bonusUzs: z.coerce.number().int().min(0).max(1_000_000_000),
});
export type StaffInput = { name: string; phone: string | null; roleId: string; payType: PayType; baseSalaryUzs: number; kpiHundredths: number; planUzs: number | null; bonusUzs: number };

export function parseStaffInput(raw: unknown): Parsed<StaffInput> {
  const r = staffShape.safeParse(raw);
  if (!r.success) return { ok: false, errors: firstErrors(r.error) };
  const v = r.data;
  const errors: FieldErrors = {};
  const kpi = percentHundredths(v.kpiPercent || "0");
  if (kpi === null) errors.kpiPercent = "invalid";
  let phone: string | null = null;
  if (v.phone) {
    phone = normalizePhone(v.phone);
    if (!phone) errors.phone = "phone";
  }
  let plan: number | null = null;
  if (v.planUzs) {
    plan = Number(v.planUzs.replace(/\s/g, ""));
    if (!Number.isInteger(plan) || plan < 1 || plan > 100_000_000_000) errors.planUzs = "invalid";
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { name: v.name, phone, roleId: v.roleId, payType: v.payType, baseSalaryUzs: v.baseSalaryUzs, kpiHundredths: kpi!, planUzs: plan, bonusUzs: v.bonusUzs } };
}

/** Category percents from the form: { categoryId: "2.5" }; an empty field = no exception. */
export function parseCategoryKpi(raw: unknown): { categoryId: string; hundredths: number }[] | null {
  if (!raw || typeof raw !== "object") return [];
  const out: { categoryId: string; hundredths: number }[] = [];
  for (const [categoryId, v] of Object.entries(raw)) {
    if (typeof v !== "string" || !v.trim()) continue;
    const hundredths = percentHundredths(v);
    if (!UUID_RE.test(categoryId) || hundredths === null || out.length >= 100) return null;
    out.push({ categoryId, hundredths });
  }
  return out;
}

export function parseRolePerms(raw: { name: unknown; discountLimitPct: unknown; flags: Record<string, unknown> }): Parsed<RolePerms & { name: string }> {
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (name.length < 1 || name.length > 40) return { ok: false, errors: { name: "required" } };
  const flags = Object.fromEntries(ROLE_FLAGS.map((f) => [f, raw.flags[f] === true || raw.flags[f] === "on"])) as Record<RoleFlag, boolean>;
  const pct = Number(raw.discountLimitPct ?? 0);
  if (!Number.isInteger(pct) || pct < 0 || pct > 90) return { ok: false, errors: { discountLimitPct: "invalid" } };
  return { ok: true, value: { name, ...flags, discountLimitPct: flags.canDiscount ? pct : 0 } };
}
