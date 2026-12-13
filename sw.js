const CACHE_NAME = "iskoqueue-offline-v1";
const APP_SHELL = [
  "./",
  "./index.html",
  "./styles.css",
  "./offline.css",
  "./leaflet.css",
  "./leaflet.js",
  "./jspdf.umd.min.js",
  "./data.js",
  "./app.js",
  "./images/layers.png",
  "./images/layers-2x.png",
  "./images/marker-icon.png",
  "./images/marker-icon-2x.png",
  "./images/marker-shadow.png",
  "./fonts/bricolage-500.ttf",
  "./fonts/bricolage-700.ttf",
  "./fonts/bricolage-800.ttf",
  "./fonts/figtree-400.ttf",
  "./fonts/figtree-500.ttf",
  "./fonts/figtree-600.ttf",
  "./fonts/figtree-700.ttf",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((key) => key !== CACHE_NAME)
        .map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);

  if (request.method !== "GET") return;

  if (url.hostname.endsWith("tile.openstreetmap.org")) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        try {
          const response = await fetch(request);
          if (response.ok) cache.put(request, response.clone());
          return response;
        } catch {
          return new Response("", { status: 503, statusText: "Offline map tile unavailable" });
        }
      })
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => cached || fetch(request).catch(() => {
      if (request.mode === "navigate") return caches.match("./index.html");
      return new Response("", { status: 503, statusText: "Offline" });
    }))
  );
});
