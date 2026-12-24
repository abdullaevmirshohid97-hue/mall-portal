"use client";
// Cabinet "Ombor" forms (Stage 9): delivery, stocktake, correction, variant
// edit, and the barcode scanner (phone camera where the browser has BarcodeDetector).

import { useActionState, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Field, inputClass } from "@/components/admin/fields";
import {
  addVariantAction,
  adjustAction,
  archiveVariantAction,
  countAction,
  receiveAction,
  updateVariantAction,
  type StockFormState,
} from "@/server/stock-actions";

function useErr() {
  const t = useTranslations("stock");
  return (code: string | undefined) => (code ? (t.has(`errors.${code}`) ? t(`errors.${code}`) : t("errors.invalid")) : undefined);
}

function Message({ state, savedText }: { state: StockFormState; savedText: string }) {
  const err = useErr();
  if (state.errors?._form) {
    return (
      <p role="alert" className="rounded-xl bg-coral/10 px-4 py-3 text-sm font-semibold text-coral-ink">
        {err(state.errors._form)}
      </p>
    );
  }
  if (state.saved) {
    return (
      <p role="status" className="rounded-xl bg-mint/15 px-4 py-3 text-sm font-semibold">
        ✓ {savedText}
      </p>
    );
  }
  return null;
}

function NumberInput({ name, value, min, max, step }: { name: string; value?: string; min?: number; max?: number; step?: number }) {
  return function Render(p: { id: string }) {
    return <input {...p} name={name} defaultValue={value ?? ""} inputMode="numeric" type="number" min={min} max={max} step={step ?? 1} className={`${inputClass} tabular-nums`} />;
  };
}

/** Delivery / stocktake / correction for one variant; one form shown at a time. */
export function StockOps({ variantId, onHand, reserved, canSeeCost, today }: { variantId: string; onHand: number; reserved: number; canSeeCost: boolean; today: string }) {
  const t = useTranslations("stock");
  const [tab, setTab] = useState<"receipt" | "count" | "adjust">("receipt");
  return (
    <div className="grid gap-3" data-stock-ops>
      <div role="tablist" className="flex gap-1 rounded-xl bg-ink/5 p-1 text-sm font-semibold">
        {(["receipt", "count", "adjust"] as const).map((k) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`flex-1 rounded-lg px-3 py-1.5 ${tab === k ? "bg-surface shadow-sm" : "text-ink-2"}`} data-stock-tab={k}>
            {t(`tab.${k}`)}
          </button>
        ))}
      </div>
      {tab === "receipt" && <ReceiveForm variantId={variantId} canSeeCost={canSeeCost} today={today} />}
      {tab === "count" && <CountForm variantId={variantId} onHand={onHand} reserved={reserved} />}
      {tab === "adjust" && <AdjustForm variantId={variantId} />}
    </div>
  );
}

function newKey() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
}

/** A fresh key per shown form (new after each answer): pressing "save" twice records one delivery. */
function IdemKey() {
  const [key] = useState(newKey);
  return <input type="hidden" name="idem" value={key} />;
}

function ReceiveForm({ variantId, canSeeCost, today }: { variantId: string; canSeeCost: boolean; today: string }) {
  const t = useTranslations("stock");
  const err = useErr();
  const [state, action, pending] = useActionState<StockFormState, FormData>(receiveAction, { attempt: 0 });
  const v = state.values ?? {};
  const e = state.errors ?? {};
  return (
    <form action={action} key={`${variantId}-${state.attempt}`} className="grid gap-3" data-stock-receipt noValidate>
      <Message state={state} savedText={t("received", { n: state.delta ?? 0 })} />
      <input type="hidden" name="variantId" value={variantId} />
      <IdemKey key={state.attempt} />
      <fieldset disabled={pending} className="grid gap-3 sm:grid-cols-2">
        <Field name="qty" label={t("field.qty")} error={err(e.qty ?? e.variantId)}>
          {NumberInput({ name: "qty", value: v.qty, min: 1, max: 100000 })}
        </Field>
        <Field name="batchNo" label={t("field.batchNo")} hint={t("field.optional")} error={err(e.batchNo)}>
          {(p) => <input {...p} name="batchNo" defaultValue={v.batchNo ?? ""} maxLength={40} className={inputClass} />}
        </Field>
        {canSeeCost && (
          <Field name="unitCost" label={t("field.unitCost")} hint={t("field.unitCostHint")} error={err(e.unitCost)}>
            {NumberInput({ name: "unitCost", value: v.unitCost, min: 0 })}
          </Field>
        )}
        <Field name="receivedOn" label={t("field.receivedOn")} hint={t("field.optional")} error={err(e.receivedOn)}>
          {(p) => <input {...p} name="receivedOn" type="date" max={today} defaultValue={v.receivedOn ?? today} className={inputClass} />}
        </Field>
        <div className="sm:col-span-2">
          <Field name="serials" label={t("field.serials")} hint={t("field.serialsHint")} error={err(e.serials)}>
            {(p) => <textarea {...p} name="serials" rows={2} defaultValue={v.serials ?? ""} className={`${inputClass} font-mono text-sm`} />}
          </Field>
        </div>
      </fieldset>
      <button type="submit" className="btn btn-primary justify-self-start" disabled={pending}>
        {pending ? t("saving") : t("receive")}
      </button>
    </form>
  );
}

function CountForm({ variantId, onHand, reserved }: { variantId: string; onHand: number; reserved: number }) {
  const t = useTranslations("stock");
  const err = useErr();
  const [state, action, pending] = useActionState<StockFormState, FormData>(countAction, { attempt: 0 });
  const v = state.values ?? {};
  const e = state.errors ?? {};
  return (
    <form action={action} key={`${variantId}-${state.attempt}`} className="grid gap-3" data-stock-count noValidate>
      <Message state={state} savedText={state.delta ? t("counted", { delta: state.delta > 0 ? `+${state.delta}` : String(state.delta) }) : t("countSame")} />
      <p className="text-sm text-ink-2">{t("countHint", { onHand, reserved })}</p>
      <input type="hidden" name="variantId" value={variantId} />
      <fieldset disabled={pending} className="grid gap-3 sm:grid-cols-2">
        <Field name="counted" label={t("field.counted")} error={err(e.counted)}>
          {NumberInput({ name: "counted", value: v.counted, min: reserved })}
        </Field>
        <Field name="reason" label={t("field.reason")} error={err(e.reason)}>
          {(p) => <input {...p} name="reason" defaultValue={v.reason ?? t("countReason")} maxLength={300} className={inputClass} />}
        </Field>
      </fieldset>
      <button type="submit" className="btn btn-primary justify-self-start" disabled={pending}>
        {pending ? t("saving") : t("saveCount")}
      </button>
    </form>
  );
}

function AdjustForm({ variantId }: { variantId: string }) {
  const t = useTranslations("stock");
  const err = useErr();
  const [state, action, pending] = useActionState<StockFormState, FormData>(adjustAction, { attempt: 0 });
  const v = state.values ?? {};
  const e = state.errors ?? {};
  return (
    <form action={action} key={`${variantId}-${state.attempt}`} className="grid gap-3" data-stock-adjust noValidate>
      <Message state={state} savedText={t("adjusted")} />
      <input type="hidden" name="variantId" value={variantId} />
      <fieldset disabled={pending} className="grid gap-3 sm:grid-cols-2">
        <Field name="qty" label={t("field.delta")} hint={t("field.deltaHint")} error={err(e.qty)}>
          {NumberInput({ name: "qty", value: v.qty })}
        </Field>
        <Field name="reason" label={t("field.reason")} error={err(e.reason)}>
          {(p) => <input {...p} name="reason" defaultValue={v.reason ?? ""} maxLength={300} placeholder={t("field.reasonExample")} className={inputClass} />}
        </Field>
      </fieldset>
      <button type="submit" className="btn justify-self-start" disabled={pending}>
        {pending ? t("saving") : t("saveAdjust")}
      </button>
    </form>
  );
}

type VariantValues = { size?: string | null; color?: string | null; sku?: string | null; barcode?: string | null; price?: number | null; lowStockAt?: number };

/** Add a size/colour to a product (with a product picker), or edit one. */
export function VariantForm({ id, products, initial, isDefault }: { id?: string; products?: { id: string; label: string }[]; initial?: VariantValues; isDefault?: boolean }) {
  const t = useTranslations("stock");
  const err = useErr();
  const [state, action, pending] = useActionState<StockFormState, FormData>(id ? updateVariantAction : addVariantAction, { attempt: 0 });
  const v = state.values ?? {};
  const e = state.errors ?? {};
  const val = (k: keyof VariantValues) => v[k] ?? (initial?.[k] == null ? "" : String(initial[k]));
  return (
    <form action={action} key={state.attempt} className="grid gap-3" data-stock-variant={id ? "edit" : "add"} noValidate>
      <Message state={state} savedText={id ? t("variantSaved") : t("variantAdded")} />
      {id && <input type="hidden" name="id" value={id} />}
      <fieldset disabled={pending} className="grid gap-3 sm:grid-cols-2">
        {products && (
          <div className="sm:col-span-2">
            <Field name="productId" label={t("field.product")} error={err(e.productId)}>
              {(p) => (
                <select {...p} name="productId" defaultValue={v.productId ?? ""} className={inputClass}>
                  <option value="">—</option>
                  {products.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.label}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </div>
        )}
        <Field name="size" label={t("field.size")} hint={isDefault ? t("field.optional") : undefined} error={err(e.size)}>
          {(p) => <input {...p} name="size" defaultValue={val("size")} maxLength={40} placeholder="M, 42, 1 L" className={inputClass} />}
        </Field>
        <Field name="color" label={t("field.color")} error={err(e.color)}>
          {(p) => <input {...p} name="color" defaultValue={val("color")} maxLength={40} className={inputClass} />}
        </Field>
        <Field name="sku" label={t("field.sku")} hint={t("field.optional")} error={err(e.sku)}>
          {(p) => <input {...p} name="sku" defaultValue={val("sku")} maxLength={40} spellCheck={false} className={`${inputClass} font-mono`} />}
        </Field>
        <Field name="barcode" label={t("field.barcode")} hint={t("field.barcodeHint")} error={err(e.barcode)}>
          {(p) => <input {...p} name="barcode" defaultValue={val("barcode")} maxLength={32} inputMode="numeric" spellCheck={false} className={`${inputClass} font-mono`} />}
        </Field>
        <Field name="price" label={t("field.price")} hint={t("field.priceHint")} error={err(e.price)}>
          {NumberInput({ name: "price", value: val("price"), min: 1 })}
        </Field>
        <Field name="lowStockAt" label={t("field.lowStockAt")} hint={t("field.lowStockHint")} error={err(e.lowStockAt)}>
          {NumberInput({ name: "lowStockAt", value: val("lowStockAt") || "2", min: 0 })}
        </Field>
      </fieldset>
      <button type="submit" className="btn btn-primary justify-self-start" disabled={pending}>
        {pending ? t("saving") : id ? t("save") : t("addVariant")}
      </button>
    </form>
  );
}

export function ArchiveVariantButton({ id, archived }: { id: string; archived: boolean }) {
  const t = useTranslations("stock");
  const [state, action, pending] = useActionState<StockFormState, FormData>(archiveVariantAction, { attempt: 0 });
  return (
    <form action={action} className="grid gap-2" data-stock-archive>
      <Message state={state} savedText="" />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="archived" value={archived ? "0" : "1"} />
      <button type="submit" className="btn btn-sm justify-self-start" disabled={pending}>
        {archived ? t("restore") : t("archive")}
      </button>
    </form>
  );
}

const noSubscribe = () => () => {};

type Detector = { detect: (src: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type DetectorCtor = new (opts: { formats: string[] }) => Detector;

/**
 * Search box with a "scan" button. A scanner gun types the code and presses
 * Enter (works everywhere); the phone camera works where the browser has
 * BarcodeDetector (Chrome on Android). The code goes to the page as ?code=.
 */
export function ScanBox({ base, q }: { base: string; q: string }) {
  const t = useTranslations("stock");
  const router = useRouter();
  const video = useRef<HTMLVideoElement>(null);
  const [scanning, setScanning] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const supported = useSyncExternalStore(
    noSubscribe,
    () => "BarcodeDetector" in window && !!navigator.mediaDevices,
    () => false,
  );

  useEffect(() => {
    if (!scanning) return;
    let stream: MediaStream | null = null;
    let stop = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        const el = video.current;
        if (!el) return;
        el.srcObject = stream;
        await el.play();
        const Ctor = (window as unknown as { BarcodeDetector: DetectorCtor }).BarcodeDetector;
        const detector = new Ctor({ formats: ["ean_13", "ean_8", "upc_a", "code_128", "code_39", "qr_code"] });
        while (!stop) {
          const found = await detector.detect(el).catch(() => []);
          if (found[0]?.rawValue) {
            stop = true;
            router.push(`${base}?code=${encodeURIComponent(found[0].rawValue.slice(0, 40))}`);
            break;
          }
          await new Promise((r) => setTimeout(r, 250));
        }
      } catch {
        setProblem(t("scanNoCamera"));
        setScanning(false);
      }
    })();
    return () => {
      stop = true;
      stream?.getTracks().forEach((tr) => tr.stop());
    };
  }, [scanning, base, router, t]);

  return (
    <div className="grid gap-2" data-stock-scan>
      <form method="get" action={base} className="flex flex-wrap gap-2">
        <input name="q" defaultValue={q} placeholder={t("searchPlaceholder")} aria-label={t("searchPlaceholder")} className={`${inputClass} mt-0 max-w-md flex-1`} autoComplete="off" />
        <button type="submit" className="btn">
          {t("search")}
        </button>
        {supported && (
          <button type="button" className="btn" onClick={() => setScanning((s) => !s)} aria-pressed={scanning}>
            {scanning ? t("scanStop") : t("scan")}
          </button>
        )}
      </form>
      {problem && <p className="text-sm text-coral-ink">{problem}</p>}
      {scanning && <video ref={video} className="aspect-video w-full max-w-md rounded-xl bg-ink object-cover" muted playsInline />}
    </div>
  );
}
