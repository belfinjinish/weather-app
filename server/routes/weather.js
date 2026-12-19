// GET /api/weather?city=Chennai
// GET /api/weather?city=London&country=Canada&lat=42.98&lon=-81.24   (lat/lon skip the name lookup)
//
// Backup for the browser, which normally asks Open-Meteo itself (see public/js/weather-core.js,
// which builds the answer for both). Answers are cached for 10 minutes.

const express = require("express");
const { fetchWeather } = require("../../public/js/weather-core");
const { createCache } = require("../utils/cache");

const router = express.Router();
const cache = createCache({ ttlMs: 10 * 60 * 1000 });

router.get("/", async (req, res) => {
  const city = (req.query.city || "").toString().trim().slice(0, 100);
  if (!city) return res.status(400).json({ error: "Please provide a city name." });

  const lat = parseFloat(req.query.lat);
  const lon = parseFloat(req.query.lon);
  const place = Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180
    ? { lat, lon, country: (req.query.country || "").toString().slice(0, 80) }
    : undefined;

  const key = place ? `${city}|${place.country}|${lat.toFixed(2)},${lon.toFixed(2)}` : city.toLowerCase();
  const cached = cache.get(key);
  if (cached) return res.json(cached);

  try {
    const body = await fetchWeather(city, place);
    cache.set(key, body);
    res.json(body);
  } catch (err) {
    if (err.notFound) return res.status(404).json({ error: err.message });
    console.error(err);
    res.status(err.upstream ? 502 : 500).json({
      error: "Could not fetch weather. Try again.",
      detail: err.upstream ? err.message : undefined,   // the weather service's own reason
    });
  }
});

module.exports = router;
