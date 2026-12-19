// GET /api/suggest?q=ch  ->  up to 8 matching cities: [{ name, region, country, latitude, longitude }]
//
// Sources, merged and de-duplicated:
//   1. Open-Meteo geocoding: covers small towns, but only answers queries of 3+ characters.
//   2. Local list of ~4000 larger cities (data/cities.json): covers 1-2 character queries.

const express = require("express");
const { LOCAL_CITIES, countryName } = require("../utils/cityData");

const router = express.Router();

router.get("/", async (req, res) => {
  const q = (req.query.q || "").toString().trim().toLowerCase();
  if (!q) return res.json([]);

  const results = [];
  const seen = new Set();
  const add = (item) => {
    const key = `${item.name.toLowerCase()}|${item.country}`;
    if (!seen.has(key) && results.length < 8) {
      seen.add(key);
      results.push(item);
    }
  };

  if (q.length >= 3) {
    try {
      const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=8`;
      const data = await (await fetch(url)).json();
      for (const r of data.results || []) {
        add({
          name: r.name,
          region: r.admin1 || "",
          country: r.country || "",
          latitude: r.latitude,
          longitude: r.longitude,
        });
      }
    } catch (err) {
      // Geocoder unavailable: fall back to the local list only.
    }
  }

  // Prefix match on ASCII or native name; the list is sorted by population.
  for (const c of LOCAL_CITIES) {
    if (results.length >= 8) break;
    if (c.lower.startsWith(q) || c.lowerName.startsWith(q)) {
      add({ name: c.n, region: "", country: countryName(c.c), latitude: c.la, longitude: c.lo });
    }
  }

  res.json(results);
});

module.exports = router;
