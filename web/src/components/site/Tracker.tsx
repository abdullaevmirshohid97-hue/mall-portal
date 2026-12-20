"use client";
// The site's analytics tracker (Stage 7 A; F12). Sends small events to /api/e:
// a page view on every route change, a click on an element marked
// data-track="<kind>" (data-store="<slug>"), and the events <TrackEvent> names.
// The source (QR, kiosk, bot, Instagram, ...) is worked out once per tab from
// the landing URL and the referrer, and kept in sessionStorage. No cookie, no id.
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { isKind, sourceFrom, type SiteKind } from "@/lib/analytics";

const KEY = "pt_src";

function source(): string {
  try {
    const saved = sessionStorage.getItem(KEY);
    if (saved) return saved;
  } catch {
    // Storage blocked (private mode): work it out each time.
  }
  const q = new URLSearchParams(location.search);
  const s = sourceFrom({ src: q.get("src"), utmSource: q.get("utm_source"), referrer: document.referrer, selfHost: location.host });
  try {
    sessionStorage.setItem(KEY, s);
  } catch {
    // ignore
  }
  return s;
}

export function track(kind: SiteKind, extra: { s?: string; t?: string } = {}): void {
  const body = JSON.stringify({ k: kind, src: source(), ...extra });
  try {
    // text/plain: a "simple" request, no preflight; the server reads it as JSON.
    if (navigator.sendBeacon?.("/api/e", new Blob([body], { type: "text/plain" }))) return;
  } catch {
    // fall through to fetch
  }
  fetch("/api/e", { method: "POST", body, keepalive: true, headers: { "Content-Type": "text/plain" } }).catch(() => {});
}

/** In the site layout: page views and data-track clicks. */
export function SiteTracker() {
  const path = usePathname();
  useEffect(() => {
    track("page_view");
  }, [path]);
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest?.("[data-track]");
      const kind = el?.getAttribute("data-track");
      if (!el || !isKind(kind)) return;
      track(kind, { s: el.getAttribute("data-store") ?? undefined });
    };
    document.addEventListener("click", onClick, { capture: true });
    return () => document.removeEventListener("click", onClick, { capture: true });
  }, []);
  return null;
}

/** One event when a page shows (a store, a promotion, a search and its result). */
export function TrackEvent({ kind, store, term }: { kind: SiteKind; store?: string; term?: string }) {
  const last = useRef("");
  useEffect(() => {
    const key = `${kind}|${store ?? ""}|${term ?? ""}`;
    if (last.current === key) return; // React's dev double effect, or a re-render
    last.current = key;
    track(kind, { s: store, t: term });
  }, [kind, store, term]);
  return null;
}
