// Service worker: lets the app be installed and keeps working offline.
// Network first: when online everything comes fresh from the server (so code changes show up
// on the next reload); each answer is also saved, and used when the network is unavailable.

const CACHE = "weather-v4";

// The app itself, saved on install so it opens even if the first visit ends offline
const APP_FILES = [
  "/", "/css/style.css",
  "/js/weather-core.js", "/js/icons.js", "/js/background.js", "/js/map.js", "/js/app.js", "/js/ask.js",
  "/vendor/leaflet/leaflet.js", "/vendor/leaflet/leaflet.css",
  "/manifest.webmanifest", "/icons/icon-192.png",
];

// Only these API answers are worth keeping offline (not search suggestions)
const SAVED_API = ["/api/weather", "/api/cities", "/api/map/cities"];
// The browser also asks Open-Meteo directly; keep those forecasts for offline use too
const WEATHER_HOSTS = ["api.open-meteo.com", "air-quality-api.open-meteo.com"];

// Every place ever viewed adds Open-Meteo answers; keep only the most recent ones
const MAX_WEATHER_ENTRIES = 40;
async function trimWeather() {
  const cache = await caches.open(CACHE);
  const keys = (await cache.keys()).filter((req) => WEATHER_HOSTS.includes(new URL(req.url).hostname));
  await Promise.all(keys.slice(0, -MAX_WEATHER_ENTRIES).map((req) => cache.delete(req)));
}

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
  if (request.method !== "GET") return;
  if (url.origin !== self.location.origin) {
    if (!WEATHER_HOSTS.includes(url.hostname)) return;   // map tiles etc.: browser default
  } else if (url.pathname.startsWith("/api/") && !SAVED_API.includes(url.pathname)) {
    return;
  }

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          // waitUntil keeps the worker alive until the copy is saved
          event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)).then(trimWeather));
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
