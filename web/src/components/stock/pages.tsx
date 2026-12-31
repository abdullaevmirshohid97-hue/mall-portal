// Cabinet "Ombor" (Stage 9; PRD F40): what is on the shelf, what is promised to
// orders, what runs low; deliveries, stocktakes and corrections per variant; the
// movement history. Purchase prices only for those allowed (F41).
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { pickText, type LocalizedText } from "@/lib/catalog";
import { HTML_LANG, type Locale } from "@/lib/routing";
import { availabilityOf, variantLabel } from "@/lib/stock";
import * as stock from "@/server/stock";
import { NoStore, requireTenant } from "@/components/cabinet/pages";
import { PageHead } from "@/components/admin/pages";
import { ArchiveVariantButton, ScanBox, StockOps, VariantForm } from "./StockForms";

const TONE = { in: "bg-success-soft text-success", low: "bg-warning-soft text-warning", out: "bg-coral/10 text-coral-ink" } as const;
const fmt = (n: number) => new Intl.NumberFormat("ru-RU").format(n).replace(/ /g, " ");

export async function CabinetStockBody({ locale, q, filter, selected, code }: { locale: Locale; q: string; filter: stock.StockFilter; selected?: string; code?: string }) {
  const tenant = await requireTenant(locale);
  const w = await getTranslations("work");
  const t = await getTranslations("stock");
  const a = stock.stockActor(tenant);
  if (!a) return <NoStore text={w("noStore")} />;
  if (!a.canEdit) return <NoStore text={t("switchedOff")} />;

  const unit = code ? await stock.traceSerial(a, code) : null;
  const fromCode = unit?.variantId ?? (code ? await stock.findByCode(a, code) : null);
  const pick = fromCode ?? selected;
  const [rows, all, products] = await Promise.all([
    stock.listStock(a, { q, filter }),
    filter === "all" && !q ? null : stock.listStock(a),
    stock.listProductsForStock(a),
  ]);
  const everything = all ?? rows;
  const lowCount = everything.filter((r) => r.trackStock && availabilityOf(r.onHand, r.reserved, r.lowStockAt) === "low").length;
  const outCount = everything.filter((r) => r.trackStock && availabilityOf(r.onHand, r.reserved, r.lowStockAt) === "out").length;
  const current = pick ? everything.find((r) => r.variantId === pick) : undefined;
  const movements = await stock.listMovements(a, { variantId: current?.variantId, take: current ? 30 : 50 });
  const time = new Intl.DateTimeFormat(HTML_LANG[locale], { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Tashkent" });
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tashkent" }).format(new Date());
  const base = `/${locale}/stock`;
  const name = (n: unknown) => pickText(n as LocalizedText, locale);
  const link = (p: Record<string, string | undefined>) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries({ q: q || undefined, f: filter === "all" ? undefined : filter, ...p })) if (v) sp.set(k, v);
    const s = sp.toString();
    return s ? `${base}?${s}` : base;
  };

  return (
    <section className="mx-auto max-w-7xl px-4 py-6 lg:px-6" data-stock>
      <PageHead title={t("title")} />
      <p className="mt-1 max-w-3xl text-sm text-ink-2">{t("intro")}</p>

      <div className="mt-4 flex flex-wrap items-center gap-2 text-sm" role="group" aria-label={t("filter")}>
        {(["all", "low", "out"] as const).map((f) => (
          <Link key={f} href={link({ f: f === "all" ? undefined : f, v: undefined })} aria-current={filter === f ? "page" : undefined} className={`rounded-full px-3 py-1 font-semibold ${filter === f ? "bg-primary text-on-primary" : "bg-ink/5 text-ink-2"}`} data-stock-filter={f}>
            {t(`f.${f}`)}
            {f === "low" && lowCount > 0 && ` · ${lowCount}`}
            {f === "out" && outCount > 0 && ` · ${outCount}`}
          </Link>
        ))}
      </div>
      <div className="mt-3">
        <ScanBox base={base} q={q} />
        {code && !fromCode && (
          <p role="alert" className="mt-2 text-sm font-semibold text-coral-ink" data-stock-code-miss>
            {t("codeNotFound", { code: code.slice(0, 40) })}
          </p>
        )}
      </div>

      <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="overflow-x-auto rounded-[10px] border border-line bg-surface">
          {rows.length === 0 ? (
            <p className="p-6 text-sm text-ink-2">{t("empty")}</p>
          ) : (
            <table className="w-full text-sm" data-stock-table>
              <thead className="bg-ink/[0.03] text-left text-xs text-ink-3">
                <tr>
                  <th className="px-3 py-2 font-semibold">{t("col.product")}</th>
                  <th className="px-3 py-2 font-semibold">{t("col.code")}</th>
                  <th className="px-3 py-2 text-right font-semibold">{t("col.free")}</th>
                  <th className="px-3 py-2 text-right font-semibold">{t("col.reserved")}</th>
                  <th className="px-3 py-2 font-semibold">{t("col.state")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const state = r.trackStock ? availabilityOf(r.onHand, r.reserved, r.lowStockAt) : null;
                  const label = variantLabel(r);
                  return (
                    <tr key={r.variantId} className={`border-t border-line ${current?.variantId === r.variantId ? "bg-lapis-soft/50" : ""}`} data-stock-row={r.variantId}>
                      <td className="px-3 py-2">
                        <Link href={link({ v: r.variantId })} className="font-semibold hover:underline">
                          {name(r.productName)}
                        </Link>
                        {label && <span className="ml-1 text-ink-2">· {label}</span>}
                      </td>
                      <td className="px-3 py-2 font-mono text-xs text-ink-3">{r.barcode ?? r.sku ?? "—"}</td>
                      <td className="px-3 py-2 text-right font-bold tabular-nums" data-stock-free>
                        {r.trackStock ? fmt(r.onHand - r.reserved) : "—"}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-ink-2">{r.reserved ? fmt(r.reserved) : ""}</td>
                      <td className="px-3 py-2">
                        {state ? <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${TONE[state]}`}>{t(`state.${state}`)}</span> : <span className="text-xs text-ink-3">{t("notTracked")}</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <aside className="grid content-start gap-5">
          {unit && (
            <div className="rounded-[10px] border border-line bg-surface p-4 text-sm" data-serial={unit.serial}>
              <h2 className="font-bold">
                {t("serial.title")} <span className="font-mono">{unit.serial}</span>
              </h2>
              <ol className="mt-2 grid gap-1.5 border-l-2 border-line pl-3">
                <li>
                  {time.format(unit.receipt.at)} · {t("serial.received")}
                  {unit.receipt.batchNo && ` · ${t("batch", { n: unit.receipt.batchNo })}`}
                </li>
                {unit.sales.map((s) => (
                  <li key={s.soldAt.toISOString()}>
                    {time.format(s.soldAt)} · {t("serial.sold", { n: s.seq })}
                    {s.staffName && ` · ${s.staffName}`}
                    {s.returnedAt && <span className="block text-ink-2">{time.format(s.returnedAt)} · {t("serial.returned")}</span>}
                  </li>
                ))}
              </ol>
              <p className="mt-2 font-semibold">{t(unit.sales.some((s) => !s.returnedAt) ? "serial.isSold" : unit.active ? "serial.inStock" : "serial.off")}</p>
            </div>
          )}
          {current ? (
            <>
              <div className="rounded-[10px] border border-line bg-surface p-4" data-stock-current={current.variantId}>
                <h2 className="text-lg font-bold">
                  {name(current.productName)}
                  {variantLabel(current) && <span className="font-normal text-ink-2"> · {variantLabel(current)}</span>}
                </h2>
                <dl className="mt-2 grid grid-cols-3 gap-2 text-sm">
                  <div>
                    <dt className="text-ink-3">{t("col.onHand")}</dt>
                    <dd className="text-xl font-bold tabular-nums" data-stock-onhand>{fmt(current.onHand)}</dd>
                  </div>
                  <div>
                    <dt className="text-ink-3">{t("col.reserved")}</dt>
                    <dd className="text-xl font-bold tabular-nums">{fmt(current.reserved)}</dd>
                  </div>
                  <div>
                    <dt className="text-ink-3">{t("col.price")}</dt>
                    <dd className="text-xl font-bold tabular-nums">{fmt(current.priceUzs)}</dd>
                  </div>
                </dl>
                <div className="mt-4">
                  <StockOps variantId={current.variantId} onHand={current.onHand} reserved={current.reserved} canSeeCost={a.canSeeCost} today={today} />
                </div>
              </div>
              <details className="rounded-[10px] border border-line bg-surface p-4">
                <summary className="cursor-pointer font-semibold">{t("editVariant")}</summary>
                <div className="mt-3 grid gap-3">
                  <VariantForm
                    id={current.variantId}
                    isDefault={current.isDefault}
                    initial={{ size: current.size, color: current.color, sku: current.sku, barcode: current.barcode, price: current.priceUzs, lowStockAt: current.lowStockAt }}
                  />
                  {!current.isDefault && <ArchiveVariantButton id={current.variantId} archived={current.archived} />}
                </div>
              </details>
            </>
          ) : (
            <p className="rounded-[10px] border border-dashed border-line p-4 text-sm text-ink-2">{t("pickHint")}</p>
          )}
          <details className="rounded-[10px] border border-line bg-surface p-4" data-stock-add-variant>
            <summary className="cursor-pointer font-semibold">{t("addVariant")}</summary>
            <p className="mt-2 text-sm text-ink-2">{t("addVariantHint")}</p>
            <div className="mt-3">
              <VariantForm products={products.map((p) => ({ id: p.id, label: name(p.name) }))} />
            </div>
          </details>
        </aside>
      </div>

      <h2 className="mt-8 text-lg font-bold">{current ? t("historyOne") : t("history")}</h2>
      <div className="mt-3 overflow-x-auto rounded-[10px] border border-line bg-surface">
        {movements.length === 0 ? (
          <p className="p-6 text-sm text-ink-2">{t("noHistory")}</p>
        ) : (
          <table className="w-full text-sm" data-stock-history>
            <tbody>
              {movements.map((m) => (
                <tr key={m.id} className="border-t border-line first:border-t-0">
                  <td className="px-3 py-2 whitespace-nowrap text-ink-3">{time.format(m.createdAt)}</td>
                  <td className="px-3 py-2">
                    {name(m.productName)}
                    {variantLabel({ isDefault: false, size: m.size, color: m.color, sku: null }) && <span className="text-ink-2"> · {variantLabel({ isDefault: false, size: m.size, color: m.color, sku: null })}</span>}
                  </td>
                  <td className="px-3 py-2">{t(`kind.${m.kind}`)}</td>
                  <td className={`px-3 py-2 text-right font-bold tabular-nums ${m.qty > 0 && m.kind !== "release" ? "text-success" : ""}`}>{m.qty > 0 ? `+${m.qty}` : m.qty}</td>
                  <td className="px-3 py-2 text-ink-2">
                    {[m.batchNo && t("batch", { n: m.batchNo }), m.unitCostUzs != null && t("cost", { n: fmt(m.unitCostUzs) }), m.reason].filter(Boolean).join(" · ")}
                  </td>
                  <td className="px-3 py-2 text-ink-3">{m.actorName ?? t("system")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
