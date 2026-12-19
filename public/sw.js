// Service worker: lets the app be installed and keeps working offline.
// Network first: when online everything comes fresh from the server (so code changes show up
// on the next reload); each answer is also saved, and used when the network is unavailable.

const CACHE = "weather-v1";

// The app itself, saved on install so it opens even if the first visit ends offline
const APP_FILES = [
  "/", "/css/style.css",
  "/js/icons.js", "/js/background.js", "/js/map.js", "/js/app.js",
  "/vendor/leaflet/leaflet.js", "/vendor/leaflet/leaflet.css",
  "/manifest.webmanifest", "/icons/icon-192.png",
];

// Only these API answers are worth keeping offline (not search suggestions)
const SAVED_API = ["/api/weather", "/api/cities", "/api/map/cities"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(APP_FILES)).then(() => self.skipWaiting()));
});

// Remove caches from older versions of this file
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;   // map tiles etc.: browser default
  const isApi = url.pathname.startsWith("/api/");
  if (isApi && !SAVED_API.includes(url.pathname)) return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(async () => {
        const saved = await caches.match(request);
        if (saved) return saved;
        if (request.mode === "navigate") return caches.match("/");   // any page -> the app
        return Response.error();
      })
  );
});
