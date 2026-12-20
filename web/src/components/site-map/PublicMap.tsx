"use client";
// Public interactive map (Stage 3C; PRD F4, F50, F51): floors, search, store
// panel, category-by-floor. Drawing is FloorArt (shared with the editor);
// this file only handles the view, the selection and the overlays.
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { pickText, type TextLocale } from "@/lib/catalog";
import type { DirectoryCategory } from "@/lib/directory";
import { imageUrl, pickWidth } from "@/lib/images";
import {
  sortedFloors,
  levelLabel,
  type Floor,
  type MapDoc,
  type Zone,
} from "@/lib/map/doc";
import { bbox, centroid, insideOrOn, type Point } from "@/lib/map/geometry";
import { formatUzs } from "@/lib/products";
import { findRoute, startZones, type Route, type Step } from "@/lib/map/route";
import { kioskRouteUrl, phoneRouteUrl } from "@/lib/map/share";
import { telegramStoreLink } from "@/lib/telegram";
import { matchesWords, queryWords, searchKeyOf } from "@/lib/search";
import { FloorArt, type StoreInfo } from "@/components/map/FloorArt";
import { GlyphIcon } from "@/components/map/icons";
import { PhoneQr } from "./PhoneQr";
import { TelegramLink } from "@/components/site/TelegramLink";
import { PhotoStrip } from "@/components/media/PhotoStrip";
import { fitView, focusView, useViewport } from "@/components/map/useViewport";
import type { PublicMapStore } from "@/server/public-map";

export type PublicMapProps = {
  locale: TextLocale;
  doc: MapDoc;
  stores: PublicMapStore[];
  categories: DirectoryCategory[];
  initial: { store?: string; floor?: string; category?: string; from?: string; lift?: string };
  /** Mall bot username; null hides "Open in Telegram" (until Stage 6). */
  bot: string | null;
  /**
   * Kiosk mode (Stage 5 C, F35): the map fills its box, the kiosk's own search
   * replaces the search field, nothing links away from the kiosk, and the
   * route ends with QR codes to the public site (and the bot) for the phone.
   */
  kiosk?: { siteOrigin: string; fixedFrom: boolean; screenId: string };
};

type Placed = { store: PublicMapStore; floor: Floor; zone: Zone };

/** Every store zone on the map with its store, in floor order. */
const noSubscribe = () => () => {};

function placeStores(
  floors: Floor[],
  stores: Map<string, PublicMapStore>,
): Placed[] {
  const out: Placed[] = [];
  for (const floor of floors)
    for (const zone of floor.zones) {
      const store =
        zone.type === "store" && zone.storeId
          ? stores.get(zone.storeId)
          : undefined;
      if (store) out.push({ store, floor, zone });
    }
  return out;
}

function Monogram({
  name,
  url,
  size,
}: {
  name: string;
  url: string | null;
  size: number;
}) {
  return (
    <span
      className="grid shrink-0 place-items-center overflow-hidden rounded-full border-2 border-[#c9a45c] bg-[#fbf6ea] font-bold text-[#9a6a12]"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.42,
        fontFamily: "var(--font-display, Georgia, serif)",
      }}
      aria-hidden="true"
    >
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- our own /media WebP logo
        <img src={url} alt="" className="size-full object-cover" />
      ) : (
        Array.from(name.trim())[0]?.toUpperCase()
      )}
    </span>
  );
}

export function PublicMap({
  locale,
  doc,
  stores,
  categories,
  initial,
  bot,
  kiosk,
}: PublicMapProps) {
  const t = useTranslations("site.mapPage");
  const d = useTranslations("site.directory");
  const floors = useMemo(() => sortedFloors(doc), [doc]);
  const byId = useMemo(() => new Map(stores.map((x) => [x.id, x])), [stores]);
  const placed = useMemo(() => placeStores(floors, byId), [floors, byId]);
  const info = useMemo(
    () =>
      new Map<string, StoreInfo>(
        stores.map((x) => [
          x.id,
          { id: x.id, name: x.name, unit: x.unit, logoUrl: x.logoUrl },
        ]),
      ),
    [stores],
  );
  const catById = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );

  const opened = placed.find((p) => p.store.slug === initial.store);
  // Route (F5): from an entrance or QR sticker to the selected store.
  const starts = useMemo(() => startZones(doc), [doc]);
  // ?store + ?from (the kiosk "take it to your phone" QR): the route opens by itself.
  const [auto] = useState(() => {
    const from = opened ? starts.find((x) => x.zone.id === initial.from) : undefined;
    if (!opened || !from) return null;
    const lift = initial.lift === "1";
    const r = findRoute(doc, from.zone.id, opened.zone.id, { onlyLift: lift });
    return { lift, floorId: r?.legs[0]?.floorId ?? from.floor.id };
  });
  const [floorId, setFloorId] = useState(
    auto?.floorId ??
      opened?.floor.id ??
      floors.find((f) => f.id === initial.floor)?.id ??
      floors[0]?.id,
  );
  const [selected, setSelected] = useState<string | null>(
    opened?.store.id ?? null,
  );
  const [category, setCategory] = useState<string | null>(
    categories.find((c) => c.slug === initial.category)?.id ?? null,
  );
  const [q, setQ] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [routing, setRouting] = useState(auto !== null);
  const [fromId, setFromId] = useState(
    starts.find((x) => x.zone.id === initial.from)?.zone.id ?? starts[0]?.zone.id ?? "",
  );
  const [onlyLift, setOnlyLift] = useState(auto?.lift ?? false);
  const floor = floors.find((f) => f.id === floorId) ?? floors[0];
  // This site's own origin for the phone QR; empty while rendering on the server.
  const hereOrigin = useSyncExternalStore(noSubscribe, () => window.location.origin, () => "");
  // A kiosk lives on ekran.[domain]: the phone must open the public site.
  const origin = kiosk?.siteOrigin ?? hereOrigin;

  // "You are here": a QR or entrance zone named in ?from= (kiosk stickers).
  const youAt = useMemo(() => {
    if (!initial.from) return null;
    for (const f of floors) {
      const z = f.zones.find(
        (z) =>
          z.id === initial.from && (z.type === "qr" || z.type === "entrance"),
      );
      if (z) return { floorId: f.id, point: centroid(z.points) };
    }
    return null;
  }, [floors, initial.from]);

  const svgRef = useRef<SVGSVGElement>(null);
  const startView = () => {
    if (!floor) return { x: 0, y: 0, w: 1200, h: 760 };
    return fitView(floor);
  };
  const tapRef = useRef<(p: Point) => void>(() => {});
  const vp = useViewport(svgRef, startView(), tapRef);
  // On a portrait phone a whole landscape floor is a thin strip: start closer
  // (about 60% of the width) and let the user pan.
  const screenFit = (f: Floor, focus?: Point) => {
    const r = svgRef.current?.getBoundingClientRect();
    if (!r || r.width >= r.height) return fitView(f);
    const w = f.width * 0.62;
    const k = w / r.width;
    const h = r.height * k;
    const c = focus ?? selectedCenter(f);
    // The floor starts below the search and floor buttons (~150 px); a chosen
    // store sits in the top third, above the bottom sheet.
    const y = focus ? c[1] - 0.3 * h : -150 * k;
    return { x: Math.min(Math.max(c[0] - w / 2, 0), f.width - w), y, w, h };
  };
  const selectedCenter = (f: Floor): Point => {
    const hit = selected
      ? placed.find((p) => p.store.id === selected && p.floor.id === f.id)
      : undefined;
    return hit ? centroid(hit.zone.points) : [f.width / 2, f.height / 2];
  };

  const selectStore = (id: string | null, focus = false) => {
    if (id !== selected) setRouting(false);
    setSelected(id);
    const hit = id ? placed.find((p) => p.store.id === id) : undefined;
    const r = svgRef.current?.getBoundingClientRect();
    const portrait = !!r && r.width < r.height;
    if (hit && hit.floor.id !== floor?.id) setFloorId(hit.floor.id);
    if (hit && (portrait || hit.floor.id !== floor?.id))
      vp.setView(
        screenFit(hit.floor, portrait ? centroid(hit.zone.points) : undefined),
      );
    else if (hit && focus && r && r.width < 700)
      vp.setView(
        focusView(
          bbox(hit.zone.points),
          r.width / Math.max(1, r.height),
          40 * hit.floor.unitsPerMeter,
        ),
      );
    syncUrl({ store: hit?.store.slug, floor: hit?.floor.id ?? floor?.id });
  };

  const showFloor = (f: Floor) => {
    setFloorId(f.id);
    vp.setView(screenFit(f));
    syncUrl({ store: undefined, floor: f.id });
    if (
      !routing &&
      selected &&
      !placed.some((p) => p.store.id === selected && p.floor.id === f.id)
    )
      setSelected(null);
  };

  const syncUrl = (next: { store?: string; floor?: string }) => {
    if (kiosk) return; // the kiosk page keeps its own address
    const u = new URL(window.location.href);
    for (const [k, v] of Object.entries(next)) {
      if (v) u.searchParams.set(k, v);
      else u.searchParams.delete(k);
    }
    window.history.replaceState(null, "", u);
  };

  function tap(p: Point) {
    if (!floor) return;
    // Topmost first: what FloorArt draws last wins.
    const zone = [...floor.zones]
      .reverse()
      .find((z) => z.type === "store" && insideOrOn(p, z.points));
    const hit = zone?.storeId ? byId.get(zone.storeId) : undefined;
    selectStore(hit ? hit.id : null);
    setSearchOpen(false);
  }
  useEffect(() => {
    tapRef.current = tap;
  });

  // Category by floor (F50): which floors have stores of the chosen category.
  const catStores = useMemo(
    () =>
      category
        ? placed.filter((p) => p.store.categoryIds.includes(category))
        : [],
    [placed, category],
  );
  const perFloor = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of catStores) m.set(p.floor.id, (m.get(p.floor.id) ?? 0) + 1);
    return m;
  }, [catStores]);
  const highlight = useMemo(
    () =>
      new Set(
        catStores.filter((p) => p.floor.id === floor?.id).map((p) => p.zone.id),
      ),
    [catStores, floor],
  );

  // Search: stores by name or unit, categories by name, Latin or Cyrillic.
  const words = queryWords(q);
  const storeHits = words.length
    ? placed
        .filter((p) =>
          matchesWords(
            searchKeyOf(p.store.name as Record<string, string>, p.store.unit),
            words,
          ),
        )
        .slice(0, 6)
    : [];
  const catHits = words.length
    ? categories
        .filter((c) =>
          matchesWords(searchKeyOf(c.name as Record<string, string>), words),
        )
        .slice(0, 4)
    : [];

  const sel = selected
    ? placed.find((p) => p.store.id === selected)
    : undefined;
  const selZone = sel && sel.floor.id === floor?.id ? sel.zone.id : null;
  const route = useMemo<Route | null>(
    () => (routing && sel && fromId ? findRoute(doc, fromId, sel.zone.id, { onlyLift }) : null),
    [routing, sel, fromId, onlyLift, doc],
  );
  const start = starts.find((x) => x.zone.id === fromId);
  const legHere = route?.legs.find((l) => l.floorId === floor?.id);
  const youHere = routing
    ? start && start.floor.id === floor?.id
      ? centroid(start.zone.points)
      : null
    : youAt && youAt.floorId === floor?.id
      ? youAt.point
      : null;
  // On a phone the sheet covers the lower half: aim the view at the leg itself.
  const legView = (f: Floor, r: Route | null) => {
    const leg = r?.legs.find((l) => l.floorId === f.id);
    if (!leg) return screenFit(f);
    const b = bbox(leg.points);
    return screenFit(f, [b.x + b.w / 2, b.y + b.h / 2]);
  };
  const beginRoute = (from = fromId, lift = onlyLift) => {
    if (!sel) return;
    setRouting(true);
    const r = findRoute(doc, from, sel.zone.id, { onlyLift: lift });
    const first = floors.find((f) => f.id === (r?.legs[0]?.floorId ?? start?.floor.id));
    if (first) {
      setFloorId(first.id);
      vp.setView(legView(first, r));
    }
  };
  // First view: the first leg of a route opened from a phone QR, else the floor.
  useEffect(() => {
    if (floor) vp.setView(routing ? legView(floor, route) : screenFit(floor));
    // Once, after the first layout; later fits come from user actions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const zoneName = (z: Zone, f: Floor) =>
    (z.label ? pickText(z.label, locale) : t(`startType.${z.type === "qr" ? "qr" : "entrance"}`)) + ` · ${floorName(f)}`;
  const stepText = (st: Step): string => {
    if (st.kind === "walk") return t("step.walk", { side: st.side, m: st.meters });
    if (st.kind === "ride")
      return t("step.ride", { side: st.side, via: st.via, to: levelLabel(st.toLevel), up: st.toLevel > st.fromLevel ? "yes" : "no" });
    return t("step.arrive", { name: sel ? pickText(sel.store.name, locale) : "", unit: sel?.store.unit ?? "" });
  };
  const floorName = (f: Floor) =>
    pickText(f.name, locale) || levelLabel(f.level);

  if (!floor)
    return <p className="glass rounded-[24px] p-8 text-ink-2">{t("empty")}</p>;

  return (
    // The map is a light "paper" map by day and by night: its own tokens stay
    // day ones (text-ink re-reads the colour: an inherited colour is already the night one).
    <div
      data-theme="day"
      className={
        kiosk
          ? "relative flex h-full overflow-hidden text-ink"
          : "relative flex text-ink h-[calc(100dvh-120px)] min-h-[520px] overflow-hidden rounded-[28px] border border-[#e4d7bd] shadow-[0_30px_80px_-40px_rgba(80,60,20,.45)] max-sm:h-[calc(100dvh-140px)] max-sm:min-h-[460px] max-sm:rounded-[20px]"
      }
      style={{
        background:
          "radial-gradient(1200px 700px at 25% 0%, #fdf9f1, #efe5d3 75%)",
      }}
    >
      <div className="relative min-w-0 flex-1">
        <svg
          ref={svgRef}
          className="size-full touch-none select-none"
          viewBox={`${vp.view.x} ${vp.view.y} ${vp.view.w} ${vp.view.h}`}
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-label={t("canvas", { floor: floorName(floor) })}
          {...vp.handlers}
        >
          <FloorArt
            floor={floor}
            stores={info}
            locale={locale}
            uid="pm"
            highlight={highlight}
            dim={highlight.size > 0}
            selectedId={selZone}
            you={youHere}
            route={legHere?.points}
          />
        </svg>

        {/* Search + category-by-floor */}
        <div className={`absolute top-3 left-3 z-20 w-[min(380px,calc(100%-24px))] sm:top-5 sm:left-5 ${kiosk ? "hidden" : ""}`}>
          <div className="glass flex items-center gap-2 rounded-full py-1.5 pr-1.5 pl-4 shadow-lg">
            <svg
              viewBox="0 0 24 24"
              className="size-4 shrink-0 text-ink-3"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              aria-hidden="true"
            >
              <circle cx={11} cy={11} r={7} />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <label htmlFor="map-q" className="sr-only">
              {t("search")}
            </label>
            <input
              id="map-q"
              type="search"
              value={q}
              maxLength={80}
              placeholder={t("search")}
              onChange={(e) => {
                setQ(e.target.value);
                setSearchOpen(true);
              }}
              onFocus={() => setSearchOpen(true)}
              className="min-w-0 flex-1 bg-transparent py-1.5 text-[15px] text-ink outline-none placeholder:text-ink-3"
            />
          </div>
          {searchOpen && words.length > 0 && (
            <ul
              className="glass mt-2 max-h-[50vh] overflow-auto rounded-[20px] p-1.5 shadow-lg"
              role="listbox"
              aria-label={t("search")}
            >
              {catHits.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between gap-3 rounded-[14px] px-3 py-2 text-left hover:bg-ink/5"
                    onClick={() => {
                      setCategory(c.id);
                      setQ("");
                      setSearchOpen(false);
                    }}
                  >
                    <span className="font-semibold">
                      {pickText(c.name, locale)}
                    </span>
                    <span className="text-xs text-ink-3">{t("category")}</span>
                  </button>
                </li>
              ))}
              {storeHits.map((p) => (
                <li key={p.store.id}>
                  <button
                    type="button"
                    className="flex w-full items-center gap-3 rounded-[14px] px-3 py-2 text-left hover:bg-ink/5"
                    onClick={() => {
                      selectStore(p.store.id, true);
                      setQ("");
                      setSearchOpen(false);
                    }}
                  >
                    <Monogram
                      name={pickText(p.store.name, locale)}
                      url={p.store.logoUrl}
                      size={30}
                    />
                    <span className="min-w-0 flex-1 truncate font-semibold">
                      {pickText(p.store.name, locale)}
                    </span>
                    <span className="text-xs whitespace-nowrap text-ink-3">
                      {floorName(p.floor)} · {p.store.unit}
                    </span>
                  </button>
                </li>
              ))}
              {catHits.length + storeHits.length === 0 && (
                <li className="px-3 py-2 text-sm text-ink-3">
                  {t("noResults")}
                </li>
              )}
            </ul>
          )}
          {category && (
            <div className="glass mt-2 rounded-[20px] p-3 shadow-lg">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm">
                  <b>{pickText(catById.get(category)?.name, locale)}</b>{" "}
                  <span className="text-ink-3">{t("byFloor")}</span>
                </p>
                <button
                  type="button"
                  className="rounded-full px-2 text-ink-3 hover:text-ink"
                  onClick={() => setCategory(null)}
                  aria-label={t("clear")}
                >
                  ×
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {floors
                  .filter((f) => perFloor.get(f.id))
                  .map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => showFloor(f)}
                      aria-pressed={f.id === floor.id}
                      className="rounded-full border border-[#d9c49a] px-3 py-1 text-sm font-semibold aria-pressed:border-transparent aria-pressed:bg-[#b8892e] aria-pressed:text-white"
                    >
                      {floorName(f)} ·{" "}
                      {t("count", { n: perFloor.get(f.id) ?? 0 })}
                    </button>
                  ))}
                {catStores.length === 0 && (
                  <span className="text-sm text-ink-3">{t("noneOnMap")}</span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Floor selector */}
        <nav
          aria-label={t("floors")}
          className="absolute right-3 z-10 flex gap-1.5 max-sm:top-[64px] max-sm:left-3 max-sm:overflow-x-auto sm:top-1/2 sm:right-5 sm:-translate-y-1/2 sm:flex-col-reverse"
        >
          {floors.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => showFloor(f)}
              aria-current={f.id === floor.id ? "true" : undefined}
              title={floorName(f)}
              className="glass relative grid h-11 min-w-11 place-items-center rounded-full px-3 text-[15px] font-extrabold shadow-md aria-[current]:bg-[linear-gradient(135deg,#e2bf6e,#b8892e)] aria-[current]:text-white"
            >
              {levelLabel(f.level)}
              {perFloor.get(f.id) ? (
                <span className="absolute -top-1 -right-1 grid size-5 place-items-center rounded-full bg-ink text-[11px] text-white">
                  {perFloor.get(f.id)}
                </span>
              ) : null}
            </button>
          ))}
        </nav>

        {/* Zoom */}
        <div className="absolute bottom-4 left-4 z-10 flex flex-col gap-1.5 max-sm:left-auto max-sm:right-3">
          <button
            type="button"
            className="glass grid size-10 place-items-center rounded-full text-lg font-bold shadow-md"
            onClick={() => vp.zoom(0.7)}
            aria-label={t("zoomIn")}
          >
            +
          </button>
          <button
            type="button"
            className="glass grid size-10 place-items-center rounded-full text-lg font-bold shadow-md"
            onClick={() => vp.zoom(1 / 0.7)}
            aria-label={t("zoomOut")}
          >
            −
          </button>
          <button
            type="button"
            className="glass grid size-10 place-items-center rounded-full shadow-md"
            onClick={() => vp.setView(screenFit(floor))}
            aria-label={t("fit")}
          >
            <svg
              viewBox="0 0 24 24"
              className="size-4"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              aria-hidden="true"
            >
              <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
            </svg>
          </button>
        </div>

        {/* Floor title + legend */}
        <div className="pointer-events-none absolute bottom-4 left-1/2 z-10 -translate-x-1/2 max-sm:hidden">
          <div className="glass flex items-center gap-4 rounded-full px-5 py-2 text-sm shadow-md">
            <b className="tracking-wide">{floorName(floor)}</b>
            {(["lift", "escalator", "stairs", "wc"] as const).map((k) => (
              <span key={k} className="flex items-center gap-1.5 text-ink-2">
                <GlyphIcon name={k} className="size-4" />
                {t(`legend.${k}`)}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Store panel: a bottom sheet on phones, a column beside the map on larger screens */}
      {sel && (
        <aside
          aria-label={pickText(sel.store.name, locale)}
          className="z-30 flex flex-col max-sm:absolute overflow-hidden border border-[#e8dcc2] bg-[#fffdf8]/97 shadow-2xl backdrop-blur dark:bg-surface max-sm:inset-x-0 max-sm:bottom-0 max-sm:max-h-[62%] max-sm:rounded-t-[24px] sm:relative sm:w-[380px] sm:shrink-0 sm:border-y-0 sm:border-r-0"
        >
          <div className="h-1.5 shrink-0 bg-[linear-gradient(90deg,#e8c983,#b8892e,#e8c983)]" />
          <div className="flex items-start gap-4 p-5 pb-3">
            <Monogram
              name={pickText(sel.store.name, locale)}
              url={sel.store.logoUrl}
              size={60}
            />
            <div className="min-w-0 flex-1">
              <h2
                className="text-[22px] leading-tight font-extrabold"
                style={{ fontFamily: "var(--font-display, Georgia, serif)" }}
              >
                {pickText(sel.store.name, locale)}
              </h2>
              <p className="mt-0.5 text-sm text-ink-2">
                {floorName(sel.floor)}
                {sel.store.unit && (
                  <> · {d("unit", { unit: sel.store.unit })}</>
                )}
              </p>
              {sel.store.hours && (
                <p className="mt-0.5 text-sm text-ink-3 tabular-nums">
                  {d("hours")}: {sel.store.hours.open} – {sel.store.hours.close}
                </p>
              )}
            </div>
            <button
              type="button"
              className="-mt-1 -mr-1 grid size-9 place-items-center rounded-full text-xl text-ink-3 hover:bg-ink/5 hover:text-ink"
              onClick={() => selectStore(null)}
              aria-label={t("close")}
            >
              ×
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">
            {/* Interior photos (F51): a strip; tap opens full screen with swipe and zoom. */}
            {!routing && sel.store.photos.length > 0 && (
              <section aria-label={t("interior")} className="mb-3">
                <PhotoStrip photos={sel.store.photos} title={pickText(sel.store.name, locale)} size={104} ratio={4 / 3} className="-mx-5 px-5 pb-1" />
              </section>
            )}
            {sel.store.categoryIds.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {sel.store.categoryIds
                  .map((id) => catById.get(id))
                  .filter(Boolean)
                  .map((c) => (
                    <button
                      key={c!.id}
                      type="button"
                      onClick={() => setCategory(c!.id)}
                      className="rounded-full bg-[#f3e8cf] px-2.5 py-1 text-xs font-semibold text-[#7a5410] hover:bg-[#ead9b0]"
                    >
                      {pickText(c!.name, locale)}
                    </button>
                  ))}
              </div>
            )}
            {pickText(sel.store.description, locale) && (
              <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-ink-2">
                {pickText(sel.store.description, locale)}
              </p>
            )}

            {!routing && bot && !kiosk && (
              <TelegramLink bot={bot} storeSlug={sel.store.slug} label={t("openInTelegram")} className="mt-3 min-h-0 px-3.5 py-2 text-sm" />
            )}

            {routing && (
              <section className="mt-4" aria-label={t("route")}>
                {!kiosk?.fixedFrom && (
                <>
                <label className="block text-xs font-bold tracking-wide text-ink-3 uppercase" htmlFor="route-from">
                  {t("from")}
                </label>
                <select
                  id="route-from"
                  value={fromId}
                  onChange={(e) => {
                    setFromId(e.target.value);
                    beginRoute(e.target.value);
                  }}
                  className="mt-1 w-full rounded-[12px] border border-line bg-surface px-3 py-2 text-sm"
                >
                  {starts.map((x) => (
                    <option key={x.zone.id} value={x.zone.id}>
                      {zoneName(x.zone, x.floor)}
                    </option>
                  ))}
                </select>
                </>
                )}
                <label className="mt-2 flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={onlyLift}
                    onChange={(e) => {
                      setOnlyLift(e.target.checked);
                      beginRoute(fromId, e.target.checked);
                    }}
                    className="size-4 accent-[#b8892e]"
                  />
                  {t("onlyLift")}
                </label>
                {route ? (
                  <>
                    <p className="mt-3 text-lg font-extrabold">
                      {t("summary", { min: Math.max(1, Math.round(route.seconds / 60)), m: route.meters })}
                    </p>
                    <ol className="mt-2 grid gap-1.5">
                      {route.steps.map((st, i) => {
                        const fid = st.kind === "ride" ? st.toFloorId : st.floorId;
                        return (
                          <li key={i}>
                            <button
                              type="button"
                              onClick={() => {
                                const f = floors.find((x) => x.id === fid);
                                if (f) {
                                  setFloorId(f.id);
                                  vp.setView(legView(f, route));
                                }
                              }}
                              className="flex w-full items-start gap-3 rounded-[14px] px-2 py-2 text-left text-sm hover:bg-ink/5 aria-[current=true]:bg-[#f3e8cf]"
                              aria-current={st.kind !== "ride" && fid === floor.id ? "true" : undefined}
                            >
                              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[linear-gradient(135deg,#e2bf6e,#b8892e)] text-white">
                                {st.kind === "ride" ? (
                                  <GlyphIcon name={st.via} className="size-4" />
                                ) : st.kind === "arrive" ? (
                                  <GlyphIcon name="pin" className="size-4" />
                                ) : (
                                  <span className="text-xs font-bold">{i + 1}</span>
                                )}
                              </span>
                              <span className="pt-1">{stepText(st)}</span>
                            </button>
                          </li>
                        );
                      })}
                    </ol>
                    {/* Kiosk, tablet, desktop: continue on the phone. A phone already is one. */}
                    {sel && start && origin && (
                      <div className={kiosk ? undefined : "max-sm:hidden"} data-route-qr>
                        <PhoneQr
                          url={
                            kiosk
                              ? kioskRouteUrl({ origin, locale, screenId: kiosk.screenId, storeSlug: sel.store.slug, fromZoneId: start.zone.id, onlyLift })
                              : phoneRouteUrl({ origin, locale, storeSlug: sel.store.slug, fromZoneId: start.zone.id, onlyLift })
                          }
                          title={t("phoneQr.title")}
                          hint={t("phoneQr.hint")}
                        />
                        {kiosk && bot && (
                          <PhoneQr url={telegramStoreLink(bot, sel.store.slug)} title={t("botQr.title")} hint={t("botQr.hint")} />
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  <p className="mt-3 rounded-[12px] bg-warning-soft p-3 text-sm">{t("noRoute")}</p>
                )}
              </section>
            )}

            {!routing && sel.store.products.length > 0 && (
              <>
                <h3 className="mt-4 mb-2 text-sm font-bold tracking-wide text-ink-3 uppercase">
                  {t("products")}
                </h3>
                <ul className="grid grid-cols-3 gap-2">
                  {sel.store.products.map((p) => (
                    <li
                      key={p.id}
                      className="overflow-hidden rounded-[14px] bg-surface/70"
                    >
                      <div className="aspect-square bg-ink/5">
                        {p.photo && (
                          // eslint-disable-next-line @next/next/no-img-element -- our own /media WebP copies
                          <img
                            src={imageUrl(
                              p.photo.id,
                              pickWidth(p.photo.widths, 480),
                            )}
                            alt=""
                            className="size-full object-cover"
                            loading="lazy"
                            decoding="async"
                          />
                        )}
                      </div>
                      <div className="p-1.5">
                        <p className="truncate text-xs font-semibold">
                          {pickText(p.name, locale)}
                        </p>
                        <p className="text-xs tabular-nums">
                          <b
                            className={
                              p.salePriceUzs != null
                                ? "text-coral-ink"
                                : undefined
                            }
                          >
                            {formatUzs(p.salePriceUzs ?? p.priceUzs)}
                          </b>{" "}
                          {d("sum")}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
          <div className="flex gap-2 border-t border-line/60 p-4">
            {starts.length > 0 && (
              <button
                type="button"
                onClick={() => (routing ? setRouting(false) : beginRoute())}
                className="btn flex-1 justify-center border-[#b8892e] bg-[linear-gradient(135deg,#e2bf6e,#b8892e)] text-white"
              >
                {routing ? t("hideRoute") : t("route")}
              </button>
            )}
            {!kiosk && (
              <Link
                href={`/${locale}/stores/${sel.store.slug}`}
                className="btn btn-primary flex-1 justify-center"
              >
                {routing ? t("openStore") : sel.store.productCount > 0
                  ? t("openStoreCount", { n: sel.store.productCount })
                  : t("openStore")}
              </Link>
            )}
          </div>
        </aside>
      )}
    </div>
  );
}
