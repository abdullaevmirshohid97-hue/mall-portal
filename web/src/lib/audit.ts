// Audit log page rules (Stage 7 B; PRD F11, S7). Pure: the page, the service and tests.
// The filters come from the URL, so every value is checked before it reaches a query.

export type AuditFilter = {
  entity: string | null;
  action: string | null;
  actor: string | null;
  store: string | null;
  /** Tashkent days, inclusive. */
  from: string | null;
  to: string | null;
  /** Rows with a smaller id than this (the next page). */
  before: bigint | null;
};

export const AUDIT_PAGE = 50;

const ENTITY = /^[a-z_]{1,40}$/;
const ACTION = /^[a-z_.]{1,60}$/;
const ACTOR = /^[A-Za-z0-9_-]{1,64}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const one = (v: unknown): string => (Array.isArray(v) ? String(v[0] ?? "") : typeof v === "string" ? v : "").trim();
const match = (v: unknown, re: RegExp): string | null => {
  const s = one(v);
  return re.test(s) ? s : null;
};
const day = (v: unknown): string | null => {
  const s = match(v, DAY);
  return s && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s) ? s : null;
};

/** URL search params -> a safe filter; anything malformed is simply ignored. */
export function parseAuditFilter(sp: Record<string, unknown>): AuditFilter {
  const b = match(sp.before, /^\d{1,18}$/);
  let from = day(sp.from);
  let to = day(sp.to);
  if (from && to && from > to) [from, to] = [to, from];
  return {
    entity: match(sp.entity, ENTITY),
    action: match(one(sp.action).toLowerCase(), ACTION),
    actor: match(sp.actor, ACTOR),
    store: match(one(sp.store).toLowerCase(), UUID),
    from,
    to,
    before: b ? BigInt(b) : null,
  };
}

/** A filter -> the URL query that shows it (empty values left out). */
export function auditQuery(f: AuditFilter, extra: Record<string, string> = {}): string {
  const q = new URLSearchParams();
  for (const k of ["entity", "action", "actor", "store", "from", "to"] as const) if (f[k]) q.set(k, f[k]!);
  if (f.before !== null) q.set("before", f.before.toString());
  for (const [k, v] of Object.entries(extra)) q.set(k, v);
  const s = q.toString();
  return s ? `?${s}` : "";
}

/** "2026-12-20" (a Tashkent day) -> the UTC instant it starts at. */
export function tashkentDayStart(day: string): Date {
  return new Date(Date.parse(`${day}T00:00:00Z`) - 5 * 3600_000);
}

/** Keys whose values are secrets or derived from one (an invitation's token hash...): never shown. */
const SECRET_KEY = /hash|token|secret|password|otp|code_?hash/i;

/** Shows a JSON snapshot compactly, secrets redacted; long ones are cut (the page is not an export). */
export function snapshot(v: unknown, max = 2000): string {
  if (v === null || v === undefined) return "";
  const s = JSON.stringify(v, (key, value) => (key && SECRET_KEY.test(key) ? "[hidden]" : value), 2);
  return s.length > max ? `${s.slice(0, max)}\n…` : s;
}
