// GET /api/suggest?q=ch  ->  up to 8 matching cities: [{ name, region, country, latitude, longitude }]
//
// Searches the local list of ~4000 larger cities (data/cities.json), so it also works for
// 1-2 letters. The browser adds Open-Meteo's place search (small towns) for 3+ letters itself.

const express = require("express");
const { LOCAL_CITIES, countryName } = require("../utils/cityData");

const router = express.Router();

router.get("/", (req, res) => {
  const q = (req.query.q || "").toString().trim().toLowerCase();
  if (!q) return res.json([]);

  const results = [];
  // Prefix match on ASCII or native name; the list is sorted by population.
  for (const c of LOCAL_CITIES) {
    if (results.length >= 8) break;
    if (c.lower.startsWith(q) || c.lowerName.startsWith(q)) {
      results.push({ name: c.n, region: "", country: countryName(c.c), latitude: c.la, longitude: c.lo });
    }
  }
  res.json(results);
});

module.exports = router;
