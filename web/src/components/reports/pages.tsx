// Reports (Stage 14; PRD F26, F33): the store's sales journal and customer
// base in the cabinet, and the mall's overview of all stores in the admin.
// Filters are a plain GET form, so a report is a link that can be bookmarked.
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { pickText, type LocalizedText } from "@/lib/catalog";
import { formatPhone } from "@/lib/orders";
import { formatUzs } from "@/lib/products";
import { parseChannel, parsePeriod, sharePct, type Channel } from "@/lib/reports";
import { HTML_LANG, type Locale } from "@/lib/routing";
import { requireStaff } from "@/components/staff/require-staff";
import { inputClass } from "@/components/admin/fields";
import { PageHead } from "@/components/admin/pages";
import { StoreCampaignsSection } from "@/components/campaigns/sections";
import { NoStore, requireTenant } from "@/components/cabinet/pages";
import { mallOverview, reportActor, salesJournal, storeCustomers } from "@/server/reports";

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
const time = (locale: Locale) => new Intl.DateTimeFormat(HTML_LANG[locale], { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Tashkent" });

async function PeriodForm({ from, to, channel, withChannel }: { from: string; to: string; channel?: Channel | null; withChannel: boolean }) {
  const t = await getTranslations("reports");
  return (
    <form method="get" className="mt-4 flex flex-wrap items-end gap-3" data-period-form>
      <label className="text-sm font-semibold">
        {t("from")}
        <input type="date" name="from" defaultValue={from} className={inputClass} />
      </label>
      <label className="text-sm font-semibold">
        {t("to")}
        <input type="date" name="to" defaultValue={to} className={inputClass} />
      </label>
      {withChannel && (
        <label className="text-sm font-semibold">
          {t("channel")}
          <select name="channel" defaultValue={channel ?? ""} className={inputClass}>
            <option value="">{t("channels.all")}</option>
            <option value="online">{t("channels.online")}</option>
            <option value="till">{t("channels.till")}</option>
          </select>
        </label>
      )}
      <button className="rounded-full bg-primary px-4 py-2 text-sm font-bold text-on-primary">{t("show")}</button>
    </form>
  );
}

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-[10px] border border-line bg-surface p-4">
      <p className="text-sm text-ink-2">{label}</p>
      <p className="mt-1 text-xl font-bold">{value}</p>
      {hint && <p className="text-xs text-ink-3">{hint}</p>}
    </div>
  );
}

/** Share bars (one hue, the label and the number always written: never colour alone). */
function Shares({ title, parts, label }: { title: string; parts: Record<string, number>; label: (k: string) => string }) {
  const whole = Object.values(parts).reduce((a, b) => a + b, 0);
  const list = Object.entries(parts).sort((a, b) => b[1] - a[1]);
  return (
    <div className="rounded-[10px] border border-line bg-surface p-4" data-shares>
      <p className="text-sm font-semibold">{title}</p>
      <ul className="mt-2 grid gap-2">
        {list.map(([k, v]) => (
          <li key={k} className="grid grid-cols-[120px_1fr_48px] items-center gap-2 text-sm">
            <span>{label(k)}</span>
            <span className="h-2 rounded-full bg-ink/8">
              <span className="block h-2 rounded-full bg-sky" style={{ width: `${sharePct(v, whole)}%` }} />
            </span>
            <span className="text-right tabular-nums">{sharePct(v, whole)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ------------------------------------------------------------------ cabinet: sales journal

export async function JournalBody({ locale, search }: { locale: Locale; search: Search }) {
  const tenant = await requireTenant(locale);
  const w = await getTranslations("work");
  const t = await getTranslations("reports");
  const m = await getTranslations("till");
  const a = reportActor(tenant);
  if (!a) return <NoStore text={w("noStore")} />;
  if (!a.enabled) return <NoStore text={t("switchedOff")} />;
  const p = parsePeriod(one(search.from), one(search.to));
  const channel = parseChannel(one(search.channel));
  const j = (await salesJournal(a, p, channel))!;
  const sum = (n: number) => `${formatUzs(n)} ${t("sum")}`;
  const fmt = time(locale);
  const method = (k: string) => (m.has(`methods.${k}`) ? m(`methods.${k}`) : k);
  const qs = new URLSearchParams({ from: p.from, to: p.to, ...(channel ? { channel } : {}) });
  return (
    <section className="mx-auto max-w-6xl px-4 py-6 lg:px-6" data-journal-page>
      <PageHead
        title={t("journalTitle")}
        action={
          <a href={`/api/cabinet/sales-export?${qs}`} className="rounded-full bg-primary px-4 py-2 text-sm font-bold text-on-primary" data-export-sales>
            {t("exportCsv")}
          </a>
        }
      />
      <p className="mt-1 max-w-3xl text-sm text-ink-2">{t("journalIntro")}</p>
      <PeriodForm from={p.from} to={p.to} channel={channel} withChannel />
      <div className="mt-4 grid gap-3 sm:grid-cols-4">
        <Tile label={t("salesCount")} value={String(j.totals.count)} />
        <Tile label={t("revenue")} value={sum(j.totals.totalUzs)} />
        <Tile label={t("discounts")} value={sum(j.totals.discountUzs)} />
        <Tile label={t("refunded")} value={sum(j.totals.refundedUzs)} hint={`${sharePct(j.totals.refundedUzs, j.totals.totalUzs)}%`} />
      </div>
      {j.totals.count > 0 && (
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <Shares title={t("byMethod")} parts={j.totals.byMethod} label={method} />
          <Shares title={t("byChannel")} parts={j.totals.byChannel} label={(k) => t(`channels.${k}`)} />
        </div>
      )}
      {j.capped && <p className="mt-3 text-sm text-warning">{t("capped")}</p>}
      {j.rows.length === 0 ? (
        <p className="mt-6 rounded-[10px] border border-line bg-surface p-6 text-ink-2">{t("empty")}</p>
      ) : (
        <div className="mt-6 overflow-x-auto">
          <table className="w-full min-w-[860px] text-sm [&_:is(th,td):first-child]:pl-0 [&_:is(th,td):last-child]:pr-0" data-journal>
            <thead className="text-left text-ink-2">
              <tr className="border-b border-line">
                <th className="px-3 py-2">{t("col.time")}</th>
                <th className="px-3 py-2">{t("col.receipt")}</th>
                <th className="px-3 py-2">{t("col.items")}</th>
                <th className="px-3 py-2 text-right">{t("col.total")}</th>
                <th className="px-3 py-2">{t("col.method")}</th>
                <th className="px-3 py-2">{t("col.who")}</th>
                <th className="px-3 py-2 text-right">{t("col.refunded")}</th>
              </tr>
            </thead>
            <tbody>
              {j.rows.map((r) => (
                <tr key={r.id} className="border-b border-line align-top" data-journal-row={r.seq}>
                  <td className="px-3 py-2 whitespace-nowrap">{fmt.format(r.createdAt)}</td>
                  <td className="px-3 py-2">
                    <span className="font-mono">{r.orderNumber ?? `№ ${r.seq}`}</span>
                    <span className="block text-xs text-ink-3">{t(`channels.${r.channel}`)}</span>
                  </td>
                  <td className="px-3 py-2">
                    {r.items.map((i, k) => (
                      <span key={k} className="block">
                        {i.title}
                        {i.variantLabel && <span className="text-ink-3"> · {i.variantLabel}</span>} × {i.qty}
                      </span>
                    ))}
                  </td>
                  <td className="px-3 py-2 text-right whitespace-nowrap">
                    <b>{sum(r.totalUzs)}</b>
                    {r.discountUzs > 0 && (
                      <span className="block text-xs text-ink-3">
                        −{sum(r.discountUzs)}
                        {r.promoCode && ` · ${r.promoCode}`}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2">{method(r.paymentMethod)}</td>
                  <td className="px-3 py-2">{r.staffName ?? "—"}</td>
                  <td className="px-3 py-2 text-right">{r.refundedUzs ? `−${sum(r.refundedUzs)}` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {j.totals.count > j.rows.length && <p className="mt-2 text-sm text-ink-3">{t("moreInFile", { n: j.rows.length, total: j.totals.count })}</p>}
        </div>
      )}
    </section>
  );
}

// ------------------------------------------------------------------ cabinet: customers

export async function CustomersBody({ locale }: { locale: Locale }) {
  const tenant = await requireTenant(locale);
  const w = await getTranslations("work");
  const t = await getTranslations("reports");
  const a = reportActor(tenant);
  if (!a) return <NoStore text={w("noStore")} />;
  if (!a.enabled) return <NoStore text={t("switchedOff")} />;
  const list = (await storeCustomers(a))!;
  const sum = (n: number) => `${formatUzs(n)} ${t("sum")}`;
  const fmt = time(locale);
  return (
    <section className="mx-auto max-w-6xl px-4 py-6 lg:px-6" data-customers-page>
      <PageHead
        title={t("customersTitle")}
        action={
          a.canExport ? (
            // A file download from an API route, not a page: a plain link is right here.
            // eslint-disable-next-line @next/next/no-html-link-for-pages
            <a href="/api/cabinet/customers-export" className="rounded-full bg-primary px-4 py-2 text-sm font-bold text-on-primary" data-export-customers>
              {t("exportCsv")}
            </a>
          ) : (
            <span className="text-sm text-ink-3">{t("exportOff")}</span>
          )
        }
      />
      <p className="mt-1 max-w-3xl text-sm text-ink-2">{t("customersIntro")}</p>
      {list.length === 0 ? (
        <p className="mt-6 rounded-[10px] border border-line bg-surface p-6 text-ink-2">{t("noCustomers")}</p>
      ) : (
        <div className="mt-6 overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm [&_:is(th,td):first-child]:pl-0 [&_:is(th,td):last-child]:pr-0" data-customers>
            <thead className="text-left text-ink-2">
              <tr className="border-b border-line">
                <th className="px-3 py-2">{t("col.customer")}</th>
                <th className="px-3 py-2 text-right">{t("col.purchases")}</th>
                <th className="px-3 py-2 text-right">{t("col.total")}</th>
                <th className="px-3 py-2">{t("col.last")}</th>
                <th className="px-3 py-2 text-right">{t("col.returns")}</th>
                <th className="px-3 py-2 text-right">{t("col.rating")}</th>
              </tr>
            </thead>
            <tbody>
              {list.slice(0, 500).map((c) => (
                <tr key={c.id} className="border-b border-line" data-customer-row>
                  <td className="px-3 py-2">
                    {c.name ?? "—"}{" "}
                    <a href={`tel:${c.phone}`} className="font-semibold text-sky">
                      {formatPhone(c.phone)}
                    </a>
                  </td>
                  <td className="px-3 py-2 text-right">
                    {c.purchases}
                    {c.orders > 0 && <span className="text-ink-3"> · {t("ordersN", { n: c.orders })}</span>}
                  </td>
                  <td className="px-3 py-2 text-right">{sum(c.totalUzs)}</td>
                  <td className="px-3 py-2">{c.lastAt ? fmt.format(c.lastAt) : "—"}</td>
                  <td className="px-3 py-2 text-right">{c.returns ? `${c.returns} · −${sum(c.refundedUzs)}` : "—"}</td>
                  <td className="px-3 py-2 text-right">{c.avgRating !== null ? `★ ${c.avgRating}` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {list.length > 500 && <p className="mt-2 text-sm text-ink-3">{t("moreInFile", { n: 500, total: list.length })}</p>}
        </div>
      )}
      <StoreCampaignsSection locale={locale} tenant={tenant} />
    </section>
  );
}

// ------------------------------------------------------------------ admin: all stores

export async function MallSalesBody({ locale, search }: { locale: Locale; search: Search }) {
  const s = await requireStaff("admin", locale);
  const t = await getTranslations("reports");
  const m = await getTranslations("till");
  const p = parsePeriod(one(search.from), one(search.to));
  const o = await mallOverview(s.access, s.userId, p);
  if (!o) return <NoStore text={t("forbidden")} />;
  const sum = (n: number) => `${formatUzs(n)} ${t("sum")}`;
  const method = (k: string) => (m.has(`methods.${k}`) ? m(`methods.${k}`) : k);
  return (
    <section className="mx-auto max-w-6xl px-4 py-6 lg:px-6" data-mall-sales>
      <PageHead title={t("mallTitle")} />
      <p className="mt-1 max-w-3xl text-sm text-ink-2">{t("mallIntro")}</p>
      <PeriodForm from={p.from} to={p.to} withChannel={false} />
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <Tile label={t("salesCount")} value={String(o.count)} />
        <Tile label={t("revenue")} value={sum(o.totalUzs)} />
        <Tile label={t("refunded")} value={sum(o.refundedUzs)} hint={`${sharePct(o.refundedUzs, o.totalUzs)}%`} />
      </div>
      {o.totalUzs > 0 && (
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <Shares title={t("byMethod")} parts={o.byMethod} label={method} />
          <Shares title={t("byChannel")} parts={{ online: o.stores.reduce((n, x) => n + x.onlineUzs, 0), till: o.stores.reduce((n, x) => n + x.tillUzs, 0) }} label={(k) => t(`channels.${k}`)} />
        </div>
      )}
      {o.stores.length === 0 ? (
        <p className="mt-6 rounded-[10px] border border-line bg-surface p-6 text-ink-2">{t("empty")}</p>
      ) : (
        <div className="mt-6 overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm [&_:is(th,td):first-child]:pl-0 [&_:is(th,td):last-child]:pr-0" data-mall-stores>
            <thead className="text-left text-ink-2">
              <tr className="border-b border-line">
                <th className="px-3 py-2">{t("col.store")}</th>
                <th className="px-3 py-2 text-right">{t("salesCount")}</th>
                <th className="px-3 py-2 text-right">{t("col.total")}</th>
                <th className="px-3 py-2 text-right">{t("channels.online")}</th>
                <th className="px-3 py-2 text-right">{t("col.refunded")}</th>
                <th className="px-3 py-2 text-right">{t("col.rating")}</th>
              </tr>
            </thead>
            <tbody>
              {o.stores.map((x) => (
                <tr key={x.storeId} className="border-b border-line" data-mall-store>
                  <td className="px-3 py-2">
                    <Link href={`/${locale}/stores/${x.storeId}`} className="font-semibold text-sky">
                      {pickText(x.name as LocalizedText, locale) || "—"}
                    </Link>
                  </td>
                  <td className="px-3 py-2 text-right">{x.count}</td>
                  <td className="px-3 py-2 text-right">{sum(x.totalUzs)}</td>
                  <td className="px-3 py-2 text-right">{sharePct(x.onlineUzs, x.totalUzs)}%</td>
                  <td className="px-3 py-2 text-right">
                    {x.refundedUzs ? `${sum(x.refundedUzs)} · ${sharePct(x.refundedUzs, x.totalUzs)}%` : "—"}
                  </td>
                  <td className="px-3 py-2 text-right">{x.rating !== null ? `★ ${x.rating} (${x.reviews})` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
