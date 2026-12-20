// Service Worker for ekran.[domain] (Stage 5 B; PRD F34, F36): a screen keeps
// playing when the network is gone, and survives a reload while offline.
//   /media/a/*        ad files: cache first (a file never changes; the player
//                     deletes files that left the playlist)
//   /_next/static/*   app code: cache first in production (hashed names);
//                     network first in development (?dev=1), so hot reload works
//   page, playlist    network first, the last good answer when offline
// Only this origin's GET requests are touched; nothing is cached for other hosts.
const MEDIA = "screen-media-v1";
const SHELL = "screen-shell-v1";
const DEV = new URL(self.location.href).searchParams.get("dev") === "1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([MEDIA, SHELL]);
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
  } else if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(DEV ? networkFirst(SHELL, request) : cacheFirst(SHELL, request));
  } else if (request.mode === "navigate" || url.pathname === "/api/screen/playlist") {
    event.respondWith(networkFirst(SHELL, request));
  }
});
