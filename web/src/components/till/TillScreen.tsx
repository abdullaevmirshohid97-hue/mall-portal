"use client";
// The till (Stage 13; F41): scan or search, the cart, discount, customer code,
// how it was paid, the seller's PIN, "To'landi". A return at the counter by
// receipt number. Prices, limits and stock are checked again on the server.
import { useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { inputClass } from "@/components/admin/fields";
import { pickText, type LocalizedText } from "@/lib/catalog";
import { formatUzs } from "@/lib/products";
import { RETURN_REASONS } from "@/lib/returns";
import { TILL_METHODS, discountFor } from "@/lib/till";
import { tillReceiptAction, tillReturnAction, tillSearchAction, tillSellAction } from "@/server/till-actions";
import type { TillItem } from "@/server/till";

type Person = { id: string; name: string; canSell: boolean; canReturn: boolean; discountLimitPct: number };
type Line = { variantId: string; title: LocalizedText; label: string; priceUzs: number; qty: number; available: number | null; serials: string[] };
type Receipt = NonNullable<Awaited<ReturnType<typeof tillReceiptAction>>>;
type Locale = "uz" | "cy" | "ru";

const newKey = () => crypto.randomUUID();

function useErr() {
  const t = useTranslations("till");
  return (code?: string) => (code ? (t.has(`errors.${code}`) ? t(`errors.${code}`) : t("errors.invalid")) : undefined);
}

const firstError = (e: Record<string, string>) => e._form ?? e.pin ?? e.staffId ?? e.discountPct ?? e.lines ?? e.serials ?? e.customerCode ?? e.method ?? e.seq ?? e.reason ?? Object.values(e)[0];

function PersonPin({ people, staffId, setStaffId, pin, setPin, label }: { people: Person[]; staffId: string; setStaffId: (v: string) => void; pin: string; setPin: (v: string) => void; label: string }) {
  const t = useTranslations("till");
  return (
    <div className="grid grid-cols-[1fr_120px] gap-2">
      <label className="text-sm font-semibold">
        {label}
        <select value={staffId} onChange={(e) => setStaffId(e.target.value)} className={inputClass} required>
          <option value="">—</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm font-semibold">
        {t("pin")}
        <input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))} type="password" inputMode="numeric" autoComplete="off" className={inputClass} required />
      </label>
    </div>
  );
}

export function TillScreen({ locale, people }: { locale: Locale; people: Person[] }) {
  const t = useTranslations("till");
  const err = useErr();
  const sum = (n: number) => `${formatUzs(n)} ${t("sum")}`;
  const [tab, setTab] = useState<"sell" | "return">("sell");

  // ---- sell
  const [q, setQ] = useState("");
  const [found, setFound] = useState<TillItem[]>([]);
  const [cart, setCart] = useState<Line[]>([]);
  const [discountPct, setDiscountPct] = useState(0);
  const [method, setMethod] = useState<string>("cash");
  const [staffId, setStaffId] = useState("");
  const [pin, setPin] = useState("");
  const [customerCode, setCustomerCode] = useState("");
  const [idemKey, setIdemKey] = useState(newKey);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  const searchRef = useRef<HTMLInputElement>(null);

  const sellers = people.filter((p) => p.canSell);
  const limit = sellers.find((p) => p.id === staffId)?.discountLimitPct ?? 0;
  const subtotal = cart.reduce((s, l) => s + l.priceUzs * l.qty, 0);
  const discount = discountFor(subtotal, discountPct);

  const add = (it: TillItem) => {
    setCart((c) => {
      const serials = it.serial ? [it.serial] : [];
      const i = c.findIndex((l) => l.variantId === it.variantId);
      // The same numbered unit scanned twice is still one piece.
      if (i >= 0) return c.map((l, k) => (k === i && !(it.serial && l.serials.includes(it.serial)) ? { ...l, qty: l.qty + 1, serials: [...l.serials, ...serials] } : l));
      return [...c, { variantId: it.variantId, title: it.title, label: it.label, priceUzs: it.priceUzs, qty: 1, available: it.available, serials }];
    });
    setMsg(null);
  };
  const setQty = (id: string, qty: number) => setCart((c) => (qty <= 0 ? c.filter((l) => l.variantId !== id) : c.map((l) => (l.variantId === id ? { ...l, qty: Math.min(qty, 10_000), serials: l.serials.slice(0, qty) } : l))));

  const search = () =>
    start(async () => {
      const text = q.trim();
      const rows = await tillSearchAction(text);
      // A scanner types the barcode and Enter: one exact hit goes straight into the cart.
      if (rows.length === 1 && (rows[0]!.barcode === text || rows[0]!.sku === text || rows[0]!.serial)) {
        add(rows[0]!);
        setQ("");
        setFound([]);
      } else setFound(rows);
      searchRef.current?.focus();
    });

  const pay = () =>
    start(async () => {
      const r = await tillSellAction({ staffId, pin, lines: cart.map((l) => ({ variantId: l.variantId, qty: l.qty, serials: l.serials })), discountPct, method, customerCode, idemKey });
      setPin("");
      if (r.ok) {
        setMsg({ ok: true, text: t("paid", { n: r.seq ?? "", sum: sum(r.totalUzs ?? 0) }) });
        setCart([]);
        setDiscountPct(0);
        setCustomerCode("");
        setFound([]);
        setIdemKey(newKey());
        searchRef.current?.focus();
      } else setMsg({ ok: false, text: err(firstError(r.errors)) ?? "" });
    });

  // ---- return
  const [seq, setSeq] = useState("");
  const [receipt, setReceipt] = useState<Receipt | null | undefined>(undefined);
  const [back, setBack] = useState<Record<string, number>>({});
  const [backSerials, setBackSerials] = useState<string[]>([]);
  const [reason, setReason] = useState<string>("disliked");
  const [note, setNote] = useState("");
  const [restock, setRestock] = useState(true);
  const [rStaff, setRStaff] = useState("");
  const [rPin, setRPin] = useState("");
  const [rMsg, setRMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const findReceipt = () =>
    start(async () => {
      const r = await tillReceiptAction(seq);
      setReceipt(r);
      setBack({});
      setBackSerials([]);
      setRMsg(null);
    });
  const doReturn = () =>
    start(async () => {
      const qty = Object.fromEntries(Object.entries(back).filter(([, n]) => n > 0));
      const r = await tillReturnAction({ seq, staffId: rStaff, pin: rPin, reason, note, restock, qty, serials: backSerials });
      setRPin("");
      if (r.ok) {
        setRMsg({ ok: true, text: t(r.method === "terminal" ? "refundTerminal" : "refundCash", { sum: sum(r.refundUzs ?? 0) }) });
        setReceipt(await tillReceiptAction(seq));
        setBack({});
        setBackSerials([]);
        setNote("");
      } else setRMsg({ ok: false, text: err(firstError(r.errors)) ?? "" });
    });

  const tabBtn = (k: "sell" | "return") => (
    <button type="button" onClick={() => setTab(k)} aria-pressed={tab === k} className={`rounded-full px-4 py-1.5 text-sm font-semibold ${tab === k ? "bg-primary text-on-primary" : "bg-ink/5 text-ink-2"}`}>
      {t(`tab.${k}`)}
    </button>
  );

  if (people.length === 0) return <p className="mt-4 rounded-[10px] border border-line bg-surface p-6 text-ink-2">{t("noPeople")}</p>;

  return (
    <div className="mt-4 grid gap-4" data-till>
      <div className="flex gap-2">
        {tabBtn("sell")}
        {tabBtn("return")}
      </div>

      {tab === "sell" ? (
        <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
          <div className="grid content-start gap-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                search();
              }}
              className="flex gap-2"
            >
              <input ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("searchHint")} aria-label={t("search")} autoFocus className={`${inputClass} mt-0 flex-1`} data-till-search />
              <button disabled={busy || q.trim().length < 2} className="rounded-full bg-primary px-4 py-2 text-sm font-bold text-on-primary disabled:opacity-50">
                {t("search")}
              </button>
            </form>
            {found.length > 0 && (
              <ul className="grid gap-1 rounded-[10px] border border-line bg-surface p-2" data-till-found>
                {found.map((it) => (
                  <li key={it.variantId}>
                    <button type="button" onClick={() => add(it)} className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm hover:bg-ink/5">
                      <span>
                        {pickText(it.title, locale)}
                        {it.label && <span className="text-ink-3"> · {it.label}</span>}
                        {it.available !== null && <span className="text-ink-3"> · {t("left", { n: it.available })}</span>}
                      </span>
                      <b className="whitespace-nowrap">{sum(it.priceUzs)}</b>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {cart.length === 0 ? (
              <p className="rounded-[10px] border border-dashed border-line p-6 text-center text-ink-3">{t("emptyCart")}</p>
            ) : (
              <table className="w-full text-sm" data-till-cart>
                <tbody>
                  {cart.map((l) => (
                    <tr key={l.variantId} className="border-b border-line">
                      <td className="py-2">
                        {pickText(l.title, locale)}
                        {l.label && <span className="text-ink-3"> · {l.label}</span>}
                        {l.serials.length > 0 && <span className="block font-mono text-xs text-ink-3">{l.serials.join(", ")}</span>}
                        {l.available !== null && l.qty > l.available && <span className="block text-xs font-semibold text-coral-ink">{t("left", { n: l.available })}</span>}
                      </td>
                      <td className="w-28 py-2">
                        <input type="number" min={0} max={10000} value={l.qty} onChange={(e) => setQty(l.variantId, Number(e.target.value) || 0)} aria-label={t("qty")} className={`${inputClass} mt-0 w-20`} />
                      </td>
                      <td className="py-2 text-right font-semibold whitespace-nowrap">{sum(l.priceUzs * l.qty)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="grid content-start gap-3 rounded-[10px] border border-line bg-surface p-4">
            <PersonPin people={sellers} staffId={staffId} setStaffId={setStaffId} pin={pin} setPin={setPin} label={t("seller")} />
            <label className="text-sm font-semibold">
              {t("discount", { max: limit })}
              <input type="number" min={0} max={limit} value={discountPct} onChange={(e) => setDiscountPct(Math.max(0, Math.min(90, Math.trunc(Number(e.target.value) || 0))))} disabled={limit === 0} className={inputClass} />
            </label>
            <fieldset>
              <legend className="text-sm font-semibold">{t("method")}</legend>
              <div className="mt-1 grid grid-cols-2 gap-2">
                {TILL_METHODS.map((m) => (
                  <button key={m} type="button" onClick={() => setMethod(m)} aria-pressed={method === m} className={`rounded-lg border px-3 py-2 text-sm font-semibold ${method === m ? "border-primary bg-primary text-on-primary" : "border-line"}`}>
                    {t(`methods.${m}`)}
                  </button>
                ))}
              </div>
            </fieldset>
            <label className="text-sm font-semibold">
              {t("customerCode")}
              <input value={customerCode} onChange={(e) => setCustomerCode(e.target.value.replace(/\D/g, "").slice(0, 8))} inputMode="numeric" autoComplete="off" className={`${inputClass} tabular-nums`} data-till-customer />
              <span className="mt-1 block text-xs font-normal text-ink-3">{t("customerCodeHint")}</span>
            </label>
            <dl className="grid grid-cols-2 gap-1 text-sm">
              <dt className="text-ink-2">{t("subtotal")}</dt>
              <dd className="text-right">{sum(subtotal)}</dd>
              {discount > 0 && (
                <>
                  <dt className="text-ink-2">{t("discountSum")}</dt>
                  <dd className="text-right">−{sum(discount)}</dd>
                </>
              )}
              <dt className="text-lg font-bold">{t("total")}</dt>
              <dd className="text-right text-lg font-bold" data-till-total>
                {sum(subtotal - discount)}
              </dd>
            </dl>
            <button type="button" onClick={pay} disabled={busy || cart.length === 0 || !staffId || pin.length < 4} className="rounded-full bg-success px-4 py-3 text-base font-bold text-white disabled:opacity-50" data-till-pay>
              {busy ? t("wait") : t("pay")}
            </button>
            {msg && (
              <p role={msg.ok ? "status" : "alert"} className={`text-sm font-semibold ${msg.ok ? "text-success" : "text-coral-ink"}`}>
                {msg.text}
              </p>
            )}
          </div>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
          <div className="grid content-start gap-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                findReceipt();
              }}
              className="flex gap-2"
            >
              <input value={seq} onChange={(e) => setSeq(e.target.value.replace(/\D/g, "").slice(0, 15))} inputMode="numeric" placeholder={t("receiptNo")} aria-label={t("receiptNo")} className={`${inputClass} mt-0 flex-1`} />
              <button disabled={busy || !seq} className="rounded-full bg-primary px-4 py-2 text-sm font-bold text-on-primary disabled:opacity-50">
                {t("find")}
              </button>
            </form>
            {receipt === null && <p className="text-sm text-coral-ink">{t("errors.notFound")}</p>}
            {receipt && (
              <div className="rounded-[10px] border border-line bg-surface p-4 text-sm" data-till-receipt>
                <p className="font-semibold">
                  {t("receipt", { n: receipt.seq })} · {sum(receipt.totalUzs)} · {t(`methods.${receipt.paymentMethod}`)}
                </p>
                <table className="mt-2 w-full">
                  <tbody>
                    {receipt.items.map((i) => (
                      <tr key={i.id} className="border-b border-line">
                        <td className="py-2">
                          {i.title}
                          {i.variantLabel && <span className="text-ink-3"> · {i.variantLabel}</span>} × {i.qty}
                          {/* Part of a numbered line goes back: which units? The whole line needs no choice. */}
                          {i.serials.length > 0 && (back[i.id] ?? 0) > 0 && (back[i.id] ?? 0) < i.returnable && (
                            <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                              {t("serials")}
                              {i.serials.map((s) => (
                                <label key={s} className="flex items-center gap-1 font-mono">
                                  <input type="checkbox" checked={backSerials.includes(s)} onChange={(e) => setBackSerials((l) => (e.target.checked ? [...l, s] : l.filter((x) => x !== s)))} />
                                  {s}
                                </label>
                              ))}
                            </span>
                          )}
                        </td>
                        <td className="w-28 py-2">
                          <input
                            type="number"
                            min={0}
                            max={i.returnable}
                            value={back[i.id] ?? 0}
                            disabled={i.returnable <= 0}
                            onChange={(e) => setBack((b) => ({ ...b, [i.id]: Math.max(0, Math.min(i.returnable, Math.trunc(Number(e.target.value) || 0))) }))}
                            aria-label={t("backQty")}
                            className={`${inputClass} mt-0 w-20`}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          {receipt && (
            <div className="grid content-start gap-3 rounded-[10px] border border-line bg-surface p-4">
              <PersonPin people={people.filter((p) => p.canReturn)} staffId={rStaff} setStaffId={setRStaff} pin={rPin} setPin={setRPin} label={t("returnBy")} />
              <label className="text-sm font-semibold">
                {t("reason")}
                <select value={reason} onChange={(e) => setReason(e.target.value)} className={inputClass}>
                  {RETURN_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {t(`reasons.${r}`)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-semibold">
                {t("note")}
                <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} className={inputClass} />
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={restock} onChange={(e) => setRestock(e.target.checked)} />
                {t("restock")}
              </label>
              <button type="button" onClick={doReturn} disabled={busy || !rStaff || rPin.length < 4 || !Object.values(back).some((n) => n > 0)} className="rounded-full bg-coral px-4 py-3 font-bold text-white disabled:opacity-50" data-till-return>
                {t("doReturn")}
              </button>
              {rMsg && (
                <p role={rMsg.ok ? "status" : "alert"} className={`text-sm font-semibold ${rMsg.ok ? "text-success" : "text-coral-ink"}`}>
                  {rMsg.text}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
