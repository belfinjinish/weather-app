// World map data:
//   GET /api/map/cities              -> up to 3 largest cities per country, for map markers
//   GET /api/map/place?lat=..&lon=.. -> a display name for an arbitrary point

const express = require("express");
const { LOCAL_CITIES, countryName, distanceKm, nearestCity } = require("../utils/cityData");

const router = express.Router();
const PER_COUNTRY = 3;
const MIN_GAP_KM = 60;   // skip cities this close to a larger one (e.g. Brooklyn vs New York City)

// Computed once at startup; the source list is static.
const MAJOR_CITIES = (() => {
  const picked = {};   // country code -> selected cities
  for (const c of LOCAL_CITIES) {   // sorted by population, descending
    const list = (picked[c.c] ||= []);
    if (list.length >= PER_COUNTRY) continue;
    if (list.some((p) => distanceKm(p.la, p.lo, c.la, c.lo) < MIN_GAP_KM)) continue;
    list.push(c);
  }
  return Object.values(picked).flatMap((list) =>
    list.map((c, rank) => ({
      name: c.n,
      country: countryName(c.c),
      latitude: c.la,
      longitude: c.lo,
      rank,   // 0 = largest city in its country
    }))
  );
})();

router.get("/cities", (req, res) => {
  res.set("Cache-Control", "public, max-age=86400");   // 1 day
  res.json(MAJOR_CITIES);
});

router.get("/place", (req, res) => {
  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return res.status(400).json({ error: "Valid coordinates are required." });
  }

  // Label by distance to the nearest known city: <=25 km its name, <=150 km "Near X",
  // otherwise raw coordinates. Country is attached within 300 km.
  const near = nearestCity(lat, lon);
  let name = `${lat.toFixed(2)}°, ${lon.toFixed(2)}°`;
  let country = "";
  if (near && near.km <= 25) name = near.city.n;
  else if (near && near.km <= 150) name = `Near ${near.city.n}`;
  if (near && near.km <= 300) country = countryName(near.city.c);

  res.json({ name, country, latitude: lat, longitude: lon });
});

module.exports = router;
