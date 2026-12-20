// Service Worker for ekran.[domain] (Stage 5 B; PRD F34, F36): a screen keeps
// playing when the network is gone, and survives a reload while offline.
//   /media/a/*        ad files: cache first (a file never changes; the player
//                     deletes files that left the playlist)
//   /_next/static/*   app code: cache first in production (hashed names);
//                     network first in development (?dev=1), so hot reload works
//   page, playlist    network first, the last good answer when offline
//   /media/l/*, /media/p/*  store logos and photos for the kiosk directory
//                     (Stage 5 C): cache first (a new upload gets a new id),
//                     at most CATALOG_MAX files, the oldest go first
// Only this origin's GET requests are touched; nothing is cached for other hosts.
const MEDIA = "screen-media-v1";
const SHELL = "screen-shell-v1";
const CATALOG = "screen-catalog-v1";
const CATALOG_MAX = 600;
const DEV = new URL(self.location.href).searchParams.get("dev") === "1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([MEDIA, SHELL, CATALOG]);
      for (const name of await caches.keys()) if (!keep.has(name)) await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});

async function cacheFirst(name, request) {
  const cache = await caches.open(name);
  const hit = await cache.match(request, { ignoreVary: true });
  if (hit) return hit;
  const response = await fetch(request);
  if (response.status === 200) await cache.put(request, response.clone());
  return response;
}

/** Cache first with a size cap (cache keys keep insertion order). */
async function cacheFirstCapped(name, request, max) {
  const cache = await caches.open(name);
  const hit = await cache.match(request, { ignoreVary: true });
  if (hit) return hit;
  const response = await fetch(request);
  if (response.status === 200) {
    await cache.put(request, response.clone());
    const keys = await cache.keys();
    for (const old of keys.slice(0, Math.max(0, keys.length - max))) await cache.delete(old);
  }
  return response;
}

async function networkFirst(name, request) {
  const cache = await caches.open(name);
  try {
    const response = await fetch(request);
    if (response.status === 200) await cache.put(request, response.clone());
    return response;
  } catch (error) {
    const hit = await cache.match(request, { ignoreVary: true });
    if (hit) return hit;
    throw error;
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || request.headers.has("range")) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/media/a/")) {
    event.respondWith(cacheFirst(MEDIA, request));
  } else if (url.pathname.startsWith("/media/l/") || url.pathname.startsWith("/media/p/")) {
    event.respondWith(cacheFirstCapped(CATALOG, request, CATALOG_MAX));
  } else if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(DEV ? networkFirst(SHELL, request) : cacheFirst(SHELL, request));
  } else if (request.mode === "navigate" || url.pathname === "/api/screen/playlist") {
    event.respondWith(networkFirst(SHELL, request));
  }
});
