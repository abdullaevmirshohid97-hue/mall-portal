// The web app's internal API (web/src/app/api/internal/bot). Every call sends
// the service token and the Telegram user it is for.

export type Text = Partial<Record<"uz" | "cy" | "ru", string>>;
export type StoreHit = { slug: string; name: Text; unit: string | null };
export type StoreCard = {
  slug: string;
  name: Text;
  description: Text;
  unit: string | null;
  phone: string | null;
  telegram: string | null;
  hours: { open: string; close: string } | null;
  categories: Text[];
  promotions: number;
};
export type Promotion = { id: string; title: Text; endsAt: string; store: { slug: string; name: Text; unit: string | null; floor: number | null } | null };
export type QrPoint = { code: string; zoneKey: string | null; label: Text };
export type Tenant = {
  store: { slug: string; name: Text; unit: string | null; status: "draft" | "published" | "hidden"; completeness: number; phone: string | null; hours: { open: string; close: string } | null };
  perms: { canEditInfo: boolean; canEditCatalog: boolean; canPromote: boolean; canPromoCode: boolean };
  promotions: { id: string; title: Text; status: string; startsAt: string; endsAt: string }[] | null;
};

export type Purchase = {
  receipt: string;
  createdAt: string;
  totalUzs: number;
  refundedUzs: number;
  returnUntil: string | null;
  store: { slug: string; name: Text; unit: string | null };
  items: { title: string; variantLabel: string | null; qty: number }[];
};

export type OutboxMessage = { id: string; tg: string; text: string; unsubscribe: string };

/** What the bot needs from the web app; tests pass a fake. */
export interface WebApi {
  searchStores(tg: number, q: string): Promise<{ total: number; stores: StoreHit[] }>;
  store(tg: number, slug: string): Promise<StoreCard | null>;
  promotions(tg: number): Promise<Promotion[]>;
  qr(tg: number, code: string): Promise<QrPoint | null>;
  me(tg: number): Promise<{ ok: true; tenant: Tenant } | { ok: false; error: "notLinked" | "noAccess" }>;
  link(tg: number, code: string): Promise<boolean>;
  unlink(tg: number): Promise<boolean>;
  /** A customer's purchases, newest first; null when this Telegram user is not linked to one. */
  purchases(tg: number): Promise<Purchase[] | null>;
  linkCustomer(tg: number, code: string): Promise<boolean>;
  unlinkCustomer(tg: number): Promise<boolean>;
  /** Reports sent promo messages and takes the next ones (F33). */
  outbox(done: { id: string; ok: boolean }[]): Promise<OutboxMessage[]>;
}

export class WebApiError extends Error {
  constructor(readonly status: number) {
    super(`internal API answered ${status}`);
  }
}

/** The real client: fetch with a timeout. */
export function httpWebApi(base: string, serviceToken: string, timeoutMs = 8000): WebApi {
  const call = async (method: "GET" | "POST", path: string, body?: unknown): Promise<{ status: number; data: Record<string, unknown> }> => {
    const res = await fetch(`${base}/api/internal/bot/${path}`, {
      method,
      headers: { Authorization: `Bearer ${serviceToken}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (res.status >= 500 || res.status === 401 || res.status === 429) throw new WebApiError(res.status);
    return { status: res.status, data };
  };
  const get = (path: string, tg: number, params: Record<string, string> = {}) =>
    call("GET", `${path}?${new URLSearchParams({ ...params, tg: String(tg) })}`);
  return {
    async searchStores(tg, q) {
      const { data } = await get("stores", tg, { q });
      return { total: Number(data.total ?? 0), stores: (data.stores as StoreHit[]) ?? [] };
    },
    async store(tg, slug) {
      const { status, data } = await get(`stores/${encodeURIComponent(slug)}`, tg);
      return status === 200 ? (data.store as StoreCard) : null;
    },
    async promotions(tg) {
      const { data } = await get("promotions", tg);
      return (data.promotions as Promotion[]) ?? [];
    },
    async qr(tg, code) {
      const { status, data } = await get(`qr/${encodeURIComponent(code)}`, tg);
      return status === 200 ? (data.point as QrPoint) : null;
    },
    async me(tg) {
      const { status, data } = await get("me", tg);
      if (status === 200) return { ok: true, tenant: data.tenant as Tenant };
      return { ok: false, error: status === 404 ? "notLinked" : "noAccess" };
    },
    async link(tg, code) {
      const { status } = await call("POST", "link", { tg, code });
      return status === 200;
    },
    async unlink(tg) {
      const { data } = await call("POST", "unlink", { tg });
      return data.unlinked === true;
    },
    async purchases(tg) {
      const { status, data } = await get("purchases", tg);
      return status === 200 ? ((data.purchases as Purchase[]) ?? []) : null;
    },
    async linkCustomer(tg, code) {
      const { status } = await call("POST", "me-link", { tg, code });
      return status === 200;
    },
    async unlinkCustomer(tg) {
      const { data } = await call("POST", "me-unlink", { tg });
      return data.unlinked === true;
    },
    async outbox(done) {
      const { status, data } = await call("POST", "outbox", { done });
      if (status !== 200) throw new WebApiError(status);
      return (data.messages as OutboxMessage[]) ?? [];
    },
  };
}
