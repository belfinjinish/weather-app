// Weather for saved cities (backup for the browser, which normally asks Open-Meteo itself).
// The list lives in each visitor's browser; the server only looks up the weather.
//   GET /api/cities?lat=13.08,51.51&lon=80.27,-0.13
//     -> one entry per coordinate pair, in the same order: weather object or null

const express = require("express");
const { fetchSummaries } = require("../../public/js/weather-core");
const { createCache } = require("../utils/cache");

const router = express.Router();
const MAX_CITIES = 12;
const cache = createCache({ ttlMs: 10 * 60 * 1000 });

// Rounded to 2 decimals (about 1 km) so nearby requests share one cache entry.
const parseList = (value) => (value || "").toString().split(",").filter(Boolean).map((v) => Math.round(Number(v) * 100) / 100);

router.get("/", async (req, res) => {
  const lats = parseList(req.query.lat);
  const lons = parseList(req.query.lon);
  if (lats.length === 0) return res.json([]);

  const valid = lats.length === lons.length && lats.length <= MAX_CITIES &&
    lats.every((lat, i) => Number.isFinite(lat) && Number.isFinite(lons[i]) && Math.abs(lat) <= 90 && Math.abs(lons[i]) <= 180);
  if (!valid) {
    return res.status(400).json({ error: `Send up to ${MAX_CITIES} matching lat/lon pairs.` });
  }

  const key = `${lats.join(",")}|${lons.join(",")}`;
  const cached = cache.get(key);
  if (cached) return res.json(cached);

  try {
    const result = await fetchSummaries(lats.map((latitude, i) => ({ latitude, longitude: lons[i] })));
    if (result.every(Boolean)) cache.set(key, result);   // don't keep a partly failed answer
    res.json(result);
  } catch (err) {
    console.error(err);
    res.json(lats.map(() => null));   // the cards still show, just without weather
  }
});

module.exports = router;
