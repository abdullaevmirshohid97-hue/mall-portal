"use client";
// The kiosk (Stage 5 C; PRD F35, F15). Over the ad player:
//   ads    -> the playlist plays; the bottom bar says "Qayerga borasiz?", any touch opens
//   search -> on-screen keyboard (Latin or Cyrillic), category chips, store tiles
//   route  -> the public map in kiosk mode: "you are here", the route, and QR codes
//             that open the same route on the phone (site) or the store in the bot
// No touch for 60 s (#78) and it goes back to the ads with an empty search.
// The player keeps running underneath, so the ads go on where they were.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import type { TextLocale } from "@/lib/catalog";
import type { DirectoryCategory } from "@/lib/directory";
import {
  filterKiosk,
  KEYBOARDS,
  KIOSK_IDLE_MS,
  KIOSK_QUERY_MAX,
  kioskCategories,
  kioskStores,
  type KeyboardLayout,
  type KioskStore,
} from "@/lib/kiosk";
import type { MapDoc } from "@/lib/map/doc";
import { PublicMap } from "@/components/site-map/PublicMap";
import type { PublicMapStore } from "@/server/public-map";

type Mode = { kind: "ads" } | { kind: "search" } | { kind: "route"; slug: string };

export type KioskMap = { doc: MapDoc; stores: PublicMapStore[]; categories: DirectoryCategory[] };

export function KioskFlow({
  locale,
  map,
  start,
  siteOrigin,
  bot,
  children,
}: {
  locale: TextLocale;
  map: KioskMap | null;
  /** The kiosk's own entrance/QR zone on the map, or null (then the visitor picks a start). */
  start: string | null;
  siteOrigin: string;
  bot: string | null;
  children: ReactNode;
}) {
  const t = useTranslations("kiosk");
  const [mode, setMode] = useState<Mode>({ kind: "ads" });
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [layout, setLayout] = useState<KeyboardLayout>("latin");
  const list = useMemo(() => (map ? kioskStores(map.doc, map.stores, map.categories, locale) : []), [map, locale]);
  const cats = useMemo(() => (map ? kioskCategories(list, map.categories, locale) : []), [list, map, locale]);
  const hits = useMemo(() => filterKiosk(list, query, category), [list, query, category]);

  const home = useCallback(() => {
    setMode({ kind: "ads" });
    setQuery("");
    setCategory(null);
    setLayout("latin");
  }, []);

  // Idle: any touch or key restarts the 60 s; then back to the ads.
  useEffect(() => {
    if (mode.kind === "ads") return;
    let id = window.setTimeout(home, KIOSK_IDLE_MS);
    const touch = () => {
      window.clearTimeout(id);
      id = window.setTimeout(home, KIOSK_IDLE_MS);
    };
    window.addEventListener("pointerdown", touch, { capture: true });
    window.addEventListener("keydown", touch, { capture: true });
    return () => {
      window.clearTimeout(id);
      window.removeEventListener("pointerdown", touch, { capture: true });
      window.removeEventListener("keydown", touch, { capture: true });
    };
  }, [mode, home]);

  if (!map) return <>{children}</>;

  return (
    <div data-kiosk={mode.kind}>
      {children}
      {mode.kind === "ads" && (
        <button
          type="button"
          onClick={() => setMode({ kind: "search" })}
          className="fixed inset-0 z-10 flex items-end text-left"
          aria-label={t("where")}
          data-kiosk-start
        >
          <span className="m-[3vmin] flex w-full items-center gap-[3vmin] rounded-[3vmin] bg-white/92 px-[5vmin] py-[4vmin] text-[#1b1d22] shadow-2xl backdrop-blur">
            <span className="grid size-[10vmin] shrink-0 place-items-center rounded-full bg-[linear-gradient(135deg,#e2bf6e,#b8892e)] text-white" aria-hidden>
              <svg viewBox="0 0 24 24" className="size-[5vmin]" fill="none" stroke="currentColor" strokeWidth={2.4}>
                <circle cx={11} cy={11} r={7} />
                <path d="m20 20-3.5-3.5" />
              </svg>
            </span>
            <span className="min-w-0">
              <span className="block text-[5vmin] leading-tight font-extrabold">{t("where")}</span>
              <span className="block text-[2.8vmin] text-[#5b6070]">{t("touch")}</span>
            </span>
          </span>
        </button>
      )}

      {mode.kind === "search" && (
        <div className="fixed inset-0 z-20 flex flex-col bg-[#f6f1e7] text-[#1b1d22]" data-kiosk-search>
          <header className="flex items-center gap-4 px-6 pt-6">
            <h1 className="flex-1 text-3xl font-extrabold">{t("where")}</h1>
            <button type="button" onClick={home} className="rounded-full bg-white px-5 py-3 text-lg font-bold shadow" data-kiosk-home>
              {t("toAds")}
            </button>
          </header>
          <div className="px-6 pt-4">
            <div className="flex min-h-16 items-center rounded-2xl border-2 border-[#b8892e] bg-white px-5 text-2xl font-semibold" aria-live="polite" data-kiosk-query>
              {query ? <span>{query}</span> : <span className="text-[#8a8f9c]">{t("typeHint")}</span>}
              <span className="ml-0.5 inline-block h-8 w-0.5 animate-pulse bg-[#b8892e]" aria-hidden />
            </div>
            {cats.length > 0 && (
              <div className="-mx-6 mt-3 flex gap-2 overflow-x-auto px-6 pb-1">
                <Chip on={category === null} onClick={() => setCategory(null)}>
                  {t("all")}
                </Chip>
                {cats.map((c) => (
                  <Chip key={c.id} on={category === c.id} onClick={() => setCategory(category === c.id ? null : c.id)}>
                    {c.name}
                  </Chip>
                ))}
              </div>
            )}
          </div>
          <ul className="grid min-h-0 flex-1 auto-rows-min grid-cols-2 gap-3 overflow-y-auto p-6 sm:grid-cols-3" data-kiosk-list>
            {hits.map((s) => (
              <li key={s.id}>
                <StoreTile store={s} unit={s.unit ? t("unit", { unit: s.unit }) : null} onPick={() => setMode({ kind: "route", slug: s.slug })} />
              </li>
            ))}
            {hits.length === 0 && <li className="col-span-full py-10 text-center text-xl text-[#5b6070]">{t("noResults")}</li>}
          </ul>
          <Keyboard
            layout={layout}
            onLayout={setLayout}
            onKey={(k) => setQuery((q) => (q + k).slice(0, KIOSK_QUERY_MAX))}
            onBack={() => setQuery((q) => q.slice(0, -1))}
            onClear={() => setQuery("")}
            labels={{ space: t("space"), clear: t("clear"), back: t("backspace"), other: layout === "latin" ? "АБВ" : "ABC" }}
          />
        </div>
      )}

      {mode.kind === "route" && (
        <div className="fixed inset-0 z-20 flex flex-col bg-[#f6f1e7] text-[#1b1d22]" data-kiosk-route>
          <header className="flex items-center gap-3 p-4">
            <button type="button" onClick={() => setMode({ kind: "search" })} className="rounded-full bg-white px-5 py-3 text-lg font-bold shadow" data-kiosk-back>
              ← {t("otherStore")}
            </button>
            <span className="flex-1" />
            <button type="button" onClick={home} className="rounded-full bg-white px-5 py-3 text-lg font-bold shadow">
              {t("toAds")}
            </button>
          </header>
          <div className="min-h-0 flex-1">
            <PublicMap
              key={mode.slug}
              locale={locale}
              doc={map.doc}
              stores={map.stores}
              categories={map.categories}
              initial={{ store: mode.slug, from: start ?? undefined }}
              bot={bot}
              kiosk={{ siteOrigin, fixedFrom: start !== null }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`shrink-0 rounded-full border-2 px-5 py-2.5 text-lg font-bold whitespace-nowrap ${on ? "border-[#b8892e] bg-[#b8892e] text-white" : "border-[#e4d7bd] bg-white"}`}
    >
      {children}
    </button>
  );
}

function StoreTile({ store, unit, onPick }: { store: KioskStore; unit: string | null; onPick: () => void }) {
  return (
    <button type="button" onClick={onPick} className="flex w-full items-center gap-3 rounded-2xl bg-white p-4 text-left shadow-sm active:scale-[0.98]" data-kiosk-store={store.slug}>
      <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-full border-2 border-[#c9a45c] bg-[#fbf6ea] text-2xl font-bold text-[#9a6a12]" aria-hidden>
        {store.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- our own /media WebP logo
          <img src={store.logoUrl} alt="" className="size-full object-cover" />
        ) : (
          Array.from(store.name.trim())[0]?.toUpperCase()
        )}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-xl font-extrabold">{store.name}</span>
        <span className="block truncate text-base text-[#5b6070]">{[store.floor, unit].filter(Boolean).join(" · ")}</span>
      </span>
    </button>
  );
}

function Keyboard({
  layout,
  onLayout,
  onKey,
  onBack,
  onClear,
  labels,
}: {
  layout: KeyboardLayout;
  onLayout: (l: KeyboardLayout) => void;
  onKey: (k: string) => void;
  onBack: () => void;
  onClear: () => void;
  labels: { space: string; clear: string; back: string; other: string };
}) {
  const key = "grid h-16 min-w-0 flex-1 place-items-center rounded-xl bg-white text-2xl font-bold shadow-sm active:bg-[#f3e8cf]";
  return (
    <div className="grid gap-2 border-t border-[#e4d7bd] bg-[#ece4d4] p-3" data-kiosk-keyboard>
      {KEYBOARDS[layout].map((row) => (
        <div key={row} className="flex gap-2">
          {Array.from(row).map((k) => (
            <button key={k} type="button" className={key} onClick={() => onKey(k)} data-key={k}>
              {k.toUpperCase()}
            </button>
          ))}
        </div>
      ))}
      <div className="flex gap-2">
        <button type="button" className={`${key} max-w-36 text-lg`} onClick={() => onLayout(layout === "latin" ? "cyrillic" : "latin")} data-key-layout>
          {labels.other}
        </button>
        <button type="button" className={`${key} flex-[4] text-lg`} onClick={() => onKey(" ")}>
          {labels.space}
        </button>
        <button type="button" className={`${key} max-w-36 text-lg`} onClick={onBack} aria-label={labels.back}>
          ⌫
        </button>
        <button type="button" className={`${key} max-w-36 text-lg`} onClick={onClear}>
          {labels.clear}
        </button>
      </div>
    </div>
  );
}
