"use client";
// The screen player (Stage 5 B; PRD F34, F36). Plays the playlist in a loop:
// a picture for its seconds, a video to its end. The next ad is downloaded and
// decoded while the current one plays, then shown on top of it, so there is no
// black frame between ads. Files come through the Service Worker cache, so the
// loop goes on without the network. Every 60 s it asks for the playlist again:
// a new version replaces the old one at the next ad; 401 means "unpaired".
// Stage 5 B2: each slot may have a time-of-day window and week days (checked
// here, on the Tashkent clock, so the schedule holds offline), and the playlist
// may have a background colour and a full-screen background picture or video.
// Stage 5 D: each ad shown is counted (stats-queue, sent once a minute); in
// the night hours (feed.sleep) the screen is black; the day/night theme follows
// the Tashkent clock.
// Every swap is measured ("screen-swap" in the Performance timeline): the time
// from "this ad is done" to "the next one is on screen".
//
// The stage is driven imperatively (DOM elements, not React state): the swap
// must happen in the same frame the next ad is ready, not after a re-render.
import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { useTranslations } from "next-intl";
import { isAsleep, isPlayable, MAX_VIDEO_PLAY_S, screenTheme, type Backdrop, type Feed, type FeedItem } from "@/lib/ads";
import { flushStats, track } from "./stats-queue";

const POLL_MS = 60_000;
const EMPTY_RETRY_MS = 5_000;
const SLEEP_CHECK_MS = 30_000;
const THEME_CHECK_MS = 60_000;
const LOAD_TIMEOUT_MS = 30_000;
const MEDIA_CACHE = "screen-media-v1";
const SHELL_CACHE = "screen-shell-v1";
/** Swap measures kept in the Performance timeline (enough for a long look). */
const MAX_MEASURES = 200;

type Prepared = { item: FeedItem; pos: number; el: HTMLElement; media: HTMLImageElement | HTMLVideoElement; objectUrl: string };

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const id = window.setTimeout(resolve, ms);
    signal.addEventListener("abort", () => (window.clearTimeout(id), resolve()), { once: true });
  });

/** Removes cached ad files that are no longer in the playlist (the cache must not fill the disk). */
async function pruneCache(feed: Feed) {
  if (!("caches" in window)) return;
  const urls = [...feed.items.map((i) => i.url), ...(feed.backdrop ? [feed.backdrop.url] : [])];
  const keep = new Set(urls.map((u) => new URL(u, window.location.origin).pathname));
  const cache = await caches.open(MEDIA_CACHE);
  for (const request of await cache.keys()) if (!keep.has(new URL(request.url).pathname)) await cache.delete(request);
}

/**
 * This page and its code were loaded before the Service Worker took over, so
 * they are not in its cache yet: put them there, or a reload without the
 * network would find nothing.
 */
async function warmShell() {
  const shell = await caches.open(SHELL_CACHE);
  const code = performance
    .getEntriesByType("resource")
    .map((e) => new URL(e.name))
    .filter((u) => u.origin === window.location.origin && u.pathname.startsWith("/_next/static/"))
    .map((u) => u.pathname + u.search);
  await Promise.allSettled([window.location.pathname, ...new Set(code)].map((url) => shell.add(url)));
}

/** A file through the Service Worker cache, as an object URL (works offline). */
async function blobUrl(url: string, signal: AbortSignal): Promise<string> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return URL.createObjectURL(await response.blob());
}

/** Shows the playlist's background picture or looping video behind the ads. */
function useBackdrop(layer: RefObject<HTMLDivElement | null>) {
  const current = useRef<{ url: string; objectUrl: string } | null>(null);
  return async (backdrop: Backdrop | null) => {
    const el = layer.current;
    if (!el || (current.current?.url ?? null) === (backdrop?.url ?? null)) return;
    const old = current.current;
    current.current = backdrop ? { url: backdrop.url, objectUrl: "" } : null;
    if (backdrop) {
      try {
        const objectUrl = await blobUrl(backdrop.url, AbortSignal.timeout(LOAD_TIMEOUT_MS));
        if (current.current?.url !== backdrop.url) return URL.revokeObjectURL(objectUrl);
        current.current.objectUrl = objectUrl;
        const media = backdrop.kind === "image" ? new Image() : document.createElement("video");
        if (media instanceof HTMLVideoElement) Object.assign(media, { muted: true, loop: true, autoplay: true, playsInline: true });
        media.className = "absolute inset-0 size-full object-cover";
        media.src = objectUrl;
        el.replaceChildren(media);
        if (media instanceof HTMLVideoElement) void media.play().catch(() => {});
      } catch {
        current.current = null;
        el.replaceChildren();
      }
    } else {
      el.replaceChildren();
    }
    if (old?.objectUrl) URL.revokeObjectURL(old.objectUrl);
  };
}

export function ScreenPlayer({ locale, initial, children }: { locale: string; initial: Feed; children: ReactNode }) {
  const t = useTranslations("screens.device");
  const stage = useRef<HTMLDivElement>(null);
  const empty = useRef<HTMLDivElement>(null);
  const backdropLayer = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const night = useRef<HTMLDivElement>(null);
  const feed = useRef<Feed>(initial);
  const showBackdrop = useBackdrop(backdropLayer);
  const applyLook = useRef((f: Feed) => {
    if (frame.current) frame.current.style.backgroundColor = f.background;
    void showBackdrop(f.backdrop);
  });

  // Service Worker: offline playback and reload without the network.
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const dev = process.env.NODE_ENV === "development" ? "?dev=1" : "";
    navigator.serviceWorker
      .register(`/screen-sw.js${dev}`, { scope: "/" })
      .then(() => navigator.serviceWorker.ready)
      .then(() => warmShell())
      .catch(() => {});
  }, []);

  // Day/night theme on the mall's clock (not the device's time zone or dark mode).
  useEffect(() => {
    const apply = () => (document.documentElement.dataset.theme = screenTheme(new Date()));
    apply();
    const id = window.setInterval(apply, THEME_CHECK_MS);
    return () => window.clearInterval(id);
  }, []);

  // Playlist polling (also tells the server the screen is alive) and counters.
  useEffect(() => {
    const tick = async () => {
      try {
        const r = await fetch(`/api/screen/playlist?locale=${locale}`, { cache: "no-store" });
        if (r.status === 401) {
          window.location.reload();
          return;
        }
        if (!r.ok) return;
        const next = (await r.json()) as Feed;
        if (next.version !== feed.current.version) {
          feed.current = { version: next.version, items: next.items, background: next.background, backdrop: next.backdrop, sleep: next.sleep };
          stage.current?.setAttribute("data-feed-version", next.version);
          applyLook.current(feed.current);
          void pruneCache(feed.current).catch(() => {});
        }
      } catch {
        // Offline: keep playing what we have.
      }
      void flushStats();
    };
    void pruneCache(feed.current).catch(() => {});
    applyLook.current(feed.current);
    const id = window.setInterval(tick, POLL_MS);
    return () => window.clearInterval(id);
  }, [locale]);

  // The loop.
  useEffect(() => {
    const root = stage.current;
    if (!root) return;
    const abort = new AbortController();
    const { signal } = abort;

    const captionText = (c: NonNullable<FeedItem["caption"]>) =>
      [c.store, c.unit ? t("unit", { unit: c.unit }) : null, c.floor].filter(Boolean).join(" · ");

    async function load(item: FeedItem, pos: number): Promise<Prepared> {
      const timeout = AbortSignal.any([signal, AbortSignal.timeout(LOAD_TIMEOUT_MS)]);
      const objectUrl = await blobUrl(item.url, timeout);
      try {
        let media: HTMLImageElement | HTMLVideoElement;
        if (item.kind === "image") {
          const img = new Image();
          img.src = objectUrl;
          img.alt = "";
          await img.decode();
          media = img;
        } else {
          const video = document.createElement("video");
          video.muted = true;
          video.playsInline = true;
          video.preload = "auto";
          video.src = objectUrl;
          await new Promise<void>((resolve, reject) => {
            video.addEventListener("canplay", () => resolve(), { once: true });
            video.addEventListener("error", () => reject(new Error("video")), { once: true });
            timeout.addEventListener("abort", () => reject(new Error("timeout")), { once: true });
          });
          media = video;
        }
        media.className = "absolute inset-0 size-full object-contain";
        // No fill of its own: the playlist's colour or background shows around
        // a picture that does not fill the screen.
        const el = document.createElement("div");
        el.className = "absolute inset-0";
        el.style.visibility = "hidden";
        el.dataset.adKey = item.key;
        el.appendChild(media);
        if (item.caption) {
          const cap = document.createElement("p");
          cap.className = "absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-[4vmin] pt-[8vmin] pb-[4vmin] text-left text-[3.2vmin] font-semibold text-white";
          cap.textContent = captionText(item.caption);
          el.appendChild(cap);
        }
        return { item, pos, el, media, objectUrl };
      } catch (error) {
        URL.revokeObjectURL(objectUrl);
        throw error;
      }
    }

    /**
     * The first slot from `pos` on that may play now (outside its hours, ended,
     * broken or unreachable ones are skipped). `pos` counts the whole playlist,
     * so the order holds when slots come in and out of their hours.
     */
    async function prepareFrom(pos: number): Promise<Prepared | null> {
      const items = feed.current.items;
      const now = new Date();
      for (let k = 0; k < items.length && !signal.aborted; k++) {
        const at = (pos + k) % items.length;
        if (!isPlayable(items[at], now)) continue;
        try {
          return await load(items[at], at);
        } catch {
          // Try the next one.
        }
      }
      return null;
    }

    /** Resolves when the shown ad is done: its seconds, or the video's end (with a safety cap). */
    function played(p: Prepared): Promise<void> {
      return new Promise((resolve) => {
        const ms = p.item.kind === "image" ? p.item.durationS * 1000 : MAX_VIDEO_PLAY_S * 1000;
        const id = window.setTimeout(resolve, ms);
        const done = () => (window.clearTimeout(id), resolve());
        signal.addEventListener("abort", done, { once: true });
        if (p.media instanceof HTMLVideoElement) {
          p.media.addEventListener("ended", done, { once: true });
          p.media.addEventListener("error", done, { once: true });
        }
      });
    }

    let shown: Prepared | null = null;
    const retire = (p: Prepared | null) => {
      if (!p) return;
      if (p.media instanceof HTMLVideoElement) p.media.pause();
      p.el.remove();
      URL.revokeObjectURL(p.objectUrl);
    };

    /** Records how long the screen waited for the next ad (the ≤ 20 ms target, STAGES 5). */
    const measure = (dueAt: number, swappedAt: number) => {
      if (performance.getEntriesByName("screen-swap").length >= MAX_MEASURES) performance.clearMeasures("screen-swap");
      performance.measure("screen-swap", { start: dueAt, end: swappedAt });
      root.dataset.lastSwapMs = (swappedAt - dueAt).toFixed(1);
    };

    (async () => {
      let next = await prepareFrom(0);
      let dueAt: number | null = null;
      while (!signal.aborted) {
        if (isAsleep(feed.current.sleep, new Date())) {
          // Night: a black screen until the window ends (#78).
          retire(shown);
          retire(next);
          shown = next = null;
          dueAt = null;
          delete root.dataset.playing;
          delete root.dataset.playingAd;
          empty.current?.setAttribute("hidden", "");
          night.current?.removeAttribute("hidden");
          while (!signal.aborted && isAsleep(feed.current.sleep, new Date())) await sleep(SLEEP_CHECK_MS, signal);
          night.current?.setAttribute("hidden", "");
          next = await prepareFrom(0);
          continue;
        }
        if (!next) {
          retire(shown);
          shown = null;
          dueAt = null;
          // Nothing to play right now (e.g. outside every slot's hours): the
          // background stays; with no background, the screen's info card shows.
          if (!feed.current.backdrop) empty.current?.removeAttribute("hidden");
          delete root.dataset.playing;
          delete root.dataset.playingAd;
          await sleep(EMPTY_RETRY_MS, signal);
          next = await prepareFrom(0);
          continue;
        }
        empty.current?.setAttribute("hidden", "");
        const current: Prepared = next;
        // Added hidden on top of the old ad; a video starts playing while hidden.
        // Then, in one step, the new one shows and the old one goes: no frame
        // without a picture, and no frame with both.
        root.appendChild(current.el);
        if (current.media instanceof HTMLVideoElement) await current.media.play().catch(() => {});
        current.el.style.visibility = "";
        retire(shown);
        shown = current;
        root.dataset.playing = current.item.key;
        root.dataset.playingAd = current.item.adId;
        track("ad_shown", current.item.adId);
        if (dueAt !== null) measure(dueAt, performance.now());
        const following = prepareFrom(current.pos + 1);
        await played(current);
        dueAt = performance.now();
        next = await following;
      }
    })();

    return () => {
      abort.abort();
      retire(shown);
    };
  }, [t]);

  return (
    <div ref={frame} className="fixed inset-0" style={{ backgroundColor: initial.background }} data-screen-player>
      <div ref={backdropLayer} className="absolute inset-0" data-backdrop />
      <div ref={stage} className="absolute inset-0" data-feed-version={initial.version} />
      <div ref={night} hidden className="absolute inset-0 z-10 bg-black" data-screen-asleep />
      <div ref={empty} hidden className="absolute inset-0 grid place-items-center bg-[#0f1115] p-8 text-center text-white">
        {children}
      </div>
    </div>
  );
}
