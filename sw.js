"use strict";

const CACHE_NAME = "mesai-takip-v24";
const ASSETS = [
  "./",
  "./index.html",
  "./css/app.css",
  "./js/core.js",
  "./js/security-sync.js",
  "./js/ui.js",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (e) => {
  if (e.data && e.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

async function fetchNetworkFirst(request, fallbackUrl) {
  const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 4500) : null;
  try {
    const opts = ctrl ? { signal: ctrl.signal, cache: "no-cache" } : { cache: "no-cache" };
    const response = await fetch(request, opts);
    if (response && response.status === 200) {
      const copy = response.clone();
      const cleanUrl = new URL(request.url);
      cleanUrl.search = "";
      caches.open(CACHE_NAME)
        .then((cache) => cache.put(fallbackUrl || cleanUrl.toString(), copy))
        .catch(() => {});
      return response;
    }
  } catch (_) {
    // Fall back to cache when offline or timed out
  } finally {
    if (timer) clearTimeout(timer);
  }
  const cached =
    (await caches.match(request, { ignoreSearch: true })) ||
    (fallbackUrl ? await caches.match(fallbackUrl) : null) ||
    (fallbackUrl === "./index.html" ? await caches.match("./") : null);
  return cached || new Response("Çevrimdışı — önbellekte kaynak bulunamadı.", {
    status: 503,
    headers: { "Content-Type": "text/plain;charset=utf-8" }
  });
}

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  let url;
  try {
    url = new URL(event.request.url);
    if (url.origin !== self.location.origin) return;
  } catch (_) {
    return;
  }

  if (event.request.mode === "navigate") {
    event.respondWith(fetchNetworkFirst(event.request, "./index.html"));
    return;
  }

  if (/\.(?:js|css)$/i.test(url.pathname)) {
    event.respondWith(fetchNetworkFirst(event.request, null));
    return;
  }

  event.respondWith(
    (async () => {
      const cached = await caches.match(event.request, { ignoreSearch: true });
      const revalidatePromise = fetch(event.request)
        .then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            const cleanUrl = new URL(event.request.url);
            cleanUrl.search = "";
            caches.open(CACHE_NAME)
              .then((cache) => cache.put(cleanUrl.toString(), copy))
              .catch(() => {});
          }
          return response;
        })
        .catch(() => null);

      event.waitUntil(revalidatePromise);
      if (cached) return cached;

      const fresh = await revalidatePromise;
      return fresh || new Response("Çevrimdışı kaynak bulunamadı.", {
        status: 503,
        headers: { "Content-Type": "text/plain;charset=utf-8" }
      });
    })()
  );
});
