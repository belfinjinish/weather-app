// Weather for saved cities. The list itself lives in each visitor's browser (localStorage),
// so every visitor has their own; the server only looks up the weather.
//   GET /api/cities?lat=13.08,51.51&lon=80.27,-0.13
//     -> one entry per coordinate pair, in the same order: weather object or null

const express = require("express");
const { describe } = require("../utils/weatherCodes");
const { createCache } = require("../utils/cache");

const router = express.Router();
const MAX_CITIES = 12;
const cache = createCache({ ttlMs: 10 * 60 * 1000 });   // keyed by the coordinate list

const parseList = (value) => (value || "").toString().split(",").filter(Boolean).map(Number);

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

  // Open-Meteo accepts comma-separated coordinates, so all cities are fetched in one request.
  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lats.join(",")}&longitude=${lons.join(",")}` +
      `&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min` +
      `&forecast_days=1&timezone=auto`;
    const data = await (await fetch(url)).json();
    const list = Array.isArray(data) ? data : [data]; // a single location returns an object, not an array

    const result = lats.map((_, i) => {
      const w = list[i];
      if (!w || !w.current) return null;
      return {
        temperature: w.current.temperature_2m,
        max: w.daily.temperature_2m_max[0],
        min: w.daily.temperature_2m_min[0],
        code: w.current.weather_code,
        isDay: w.current.is_day === 1,
        description: describe(w.current.weather_code),
        timezone: w.timezone,
      };
    });
    if (result.every(Boolean)) cache.set(key, result);   // don't keep a partly failed answer
    res.json(result);
  } catch (err) {
    console.error(err);
    res.json(lats.map(() => null));   // the cards still show, just without weather
  }
});

module.exports = router;
