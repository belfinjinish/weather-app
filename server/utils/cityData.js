// Local list of ~4000 larger cities (data/cities.json), sorted by population, plus geo helpers.
// Record shape: { n: name, a: ASCII name, c: ISO country code, p: population, la: latitude, lo: longitude }

const path = require("path");

const LOCAL_CITIES = require(path.join(__dirname, "..", "..", "data", "cities.json")).map((c) => ({
  ...c,
  lower: c.a.toLowerCase(),      // precomputed for prefix search
  lowerName: c.n.toLowerCase(),
}));

const countryNames = new Intl.DisplayNames(["en"], { type: "region" });
function countryName(code) {
  try { return countryNames.of(code); } catch { return code; }
}

// Great-circle distance in km (haversine, Earth radius 6371 km).
function distanceKm(lat1, lon1, lat2, lon2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// Linear scan; returns { city, km } or null.
function nearestCity(lat, lon) {
  let best = null, bestKm = Infinity;
  for (const c of LOCAL_CITIES) {
    const km = distanceKm(lat, lon, c.la, c.lo);
    if (km < bestKm) { best = c; bestKm = km; }
  }
  return best ? { city: best, km: bestKm } : null;
}

module.exports = { LOCAL_CITIES, countryName, distanceKm, nearestCity };
