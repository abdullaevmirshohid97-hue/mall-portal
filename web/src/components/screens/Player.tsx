"use client";
// The screen player (Stage 5 B; PRD F34, F36). Plays the playlist in a loop:
// a picture for its seconds, a video to its end. The next ad is downloaded and
// decoded while the current one plays, then shown on top of it, so there is no
// black frame between ads. Files come through the Service Worker cache, so the
// loop goes on without the network. Every 60 s it asks for the playlist again:
// a new version replaces the old one at the next ad; 401 means "unpaired".
//
// The stage is driven imperatively (DOM elements, not React state): the swap
// must happen in the same frame the next ad is ready, not after a re-render.
import { useEffect, useRef, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { MAX_VIDEO_PLAY_S, playable, type Feed, type FeedItem } from "@/lib/ads";

const POLL_MS = 60_000;
const EMPTY_RETRY_MS = 5_000;
const LOAD_TIMEOUT_MS = 30_000;
const MEDIA_CACHE = "screen-media-v1";
const SHELL_CACHE = "screen-shell-v1";

type Prepared = { item: FeedItem; pos: number; el: HTMLElement; media: HTMLImageElement | HTMLVideoElement; objectUrl: string };

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const id = window.setTimeout(resolve, ms);
    signal.addEventListener("abort", () => (window.clearTimeout(id), resolve()), { once: true });
  });

/** Removes cached ad files that are no longer in the playlist (the cache must not fill the disk). */
async function pruneCache(feed: Feed) {
  if (!("caches" in window)) return;
  const keep = new Set(feed.items.map((i) => new URL(i.url, window.location.origin).pathname));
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

export function ScreenPlayer({ locale, initial, children }: { locale: string; initial: Feed; children: ReactNode }) {
  const t = useTranslations("screens.device");
  const stage = useRef<HTMLDivElement>(null);
  const empty = useRef<HTMLDivElement>(null);
  const feed = useRef<Feed>(initial);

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

  // Playlist polling (also tells the server the screen is alive).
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
          feed.current = { version: next.version, items: next.items };
          stage.current?.setAttribute("data-feed-version", next.version);
          void pruneCache(feed.current).catch(() => {});
        }
      } catch {
        // Offline: keep playing what we have.
      }
    };
    void pruneCache(feed.current).catch(() => {});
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
      const response = await fetch(item.url, { signal: timeout });
      if (!response.ok) throw new Error(`ad ${item.adId}: ${response.status}`);
      const objectUrl = URL.createObjectURL(await response.blob());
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
        const el = document.createElement("div");
        el.className = "absolute inset-0 bg-black";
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

    /** The first ad from `pos` on that can be shown now (broken or unreachable ones are skipped). */
    async function prepareFrom(pos: number): Promise<Prepared | null> {
      const items = playable(feed.current.items, new Date());
      for (let k = 0; k < items.length && !signal.aborted; k++) {
        const at = (pos + k) % items.length;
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

    (async () => {
      let next = await prepareFrom(0);
      while (!signal.aborted) {
        if (!next) {
          retire(shown);
          shown = null;
          empty.current?.removeAttribute("hidden");
          await sleep(EMPTY_RETRY_MS, signal);
          next = await prepareFrom(0);
          continue;
        }
        empty.current?.setAttribute("hidden", "");
        const current: Prepared = next;
        // On top of the old ad, then the old one goes: no frame without a picture.
        root.appendChild(current.el);
        if (current.media instanceof HTMLVideoElement) await current.media.play().catch(() => {});
        retire(shown);
        shown = current;
        root.dataset.playing = current.item.key;
        const following = prepareFrom(current.pos + 1);
        await played(current);
        next = await following;
      }
    })();

    return () => {
      abort.abort();
      retire(shown);
    };
  }, [t]);

  return (
    <div className="fixed inset-0 bg-black" data-screen-player>
      <div ref={stage} className="absolute inset-0" data-feed-version={initial.version} />
      <div ref={empty} hidden className="absolute inset-0 grid place-items-center bg-[#0f1115] p-8 text-center text-white">
        {children}
      </div>
    </div>
  );
}
