// GET /api/weather?city=Chennai
// GET /api/weather?city=London&country=Canada&lat=42.98&lon=-81.24   (lat/lon skip geocoding)
//
// Returns current conditions, the next 12 hours, 7 days of hourly chart data,
// a 10-day forecast, today's sunrise/sunset, the US air quality index,
// alerts for the next 24 hours and rain in 15-minute steps for the next 2 hours.
// Air quality comes from a second API; if it fails, `air` is null and the rest still returns.
// Answers are cached for 10 minutes (city lookups for a day); `updatedAt` says when the data was fetched.

const express = require("express");
const { describe } = require("../utils/weatherCodes");
const { buildAlerts } = require("../utils/alerts");
const { createCache } = require("../utils/cache");

const RAIN_STEPS = 8;   // 8 x 15 minutes = the next 2 hours
const weatherCache = createCache({ ttlMs: 10 * 60 * 1000 });
const placeCache = createCache({ ttlMs: 24 * 60 * 60 * 1000, maxEntries: 500 });

const router = express.Router();

// Open-Meteo answers errors as { error: true, reason: "..." }; turn those into a thrown Error
// whose message says what went wrong (it is logged and sent back to the browser).
class UpstreamError extends Error {}
async function getJson(url, options) {
  const response = await fetch(url, options);
  const body = await response.json().catch(() => null);
  if (!response.ok || !body || body.error) {
    throw new UpstreamError(`Open-Meteo ${response.status}: ${body?.reason || "unexpected answer"}`);
  }
  return body;
}

router.get("/", async (req, res) => {
  try {
    const city = (req.query.city || "").toString().trim();
    if (!city) {
      return res.status(400).json({ error: "Please provide a city name." });
    }

    let place;
    const lat = parseFloat(req.query.lat);
    const lon = parseFloat(req.query.lon);
    if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
      // Coordinates from a picked suggestion: use them as-is so same-named places aren't confused.
      place = {
        name: city,
        country: (req.query.country || "").toString().slice(0, 80),
        latitude: lat,
        longitude: lon,
      };
    } else {
      const nameKey = city.toLowerCase();
      place = placeCache.get(nameKey);
      if (!place) {
        const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1`;
        const geoData = await getJson(geoUrl);
        if (!geoData.results || geoData.results.length === 0) {
          return res.status(404).json({ error: `City "${city}" not found.` });
        }
        place = geoData.results[0];
        placeCache.set(nameKey, place);
      }
    }

    // Same name, country and spot within ~1 km -> same cached answer
    const key = `${place.name}|${place.country}|${place.latitude.toFixed(2)},${place.longitude.toFixed(2)}`;
    const cached = weatherCache.get(key);
    if (cached) return res.json(cached);

    const weatherUrl =
      `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}` +
      `&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,wind_direction_10m,` +
      `weather_code,is_day,precipitation` +
      `&hourly=temperature_2m,weather_code,relative_humidity_2m,uv_index,precipitation,pressure_msl,` +
      `apparent_temperature,wind_speed_10m,precipitation_probability,is_day,wind_gusts_10m` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset` +
      // 15-minute data; outside Europe and North America it is interpolated from hourly models
      `&minutely_15=precipitation&forecast_minutely_15=${RAIN_STEPS + 2}` +
      `&forecast_days=10&timezone=auto`;
    const airUrl =
      `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${place.latitude}&longitude=${place.longitude}` +
      `&current=us_aqi,pm2_5`;

    const [w, airData] = await Promise.all([
      getJson(weatherUrl),
      getJson(airUrl, { signal: AbortSignal.timeout(5000) }).catch(() => null),
    ]);

    // Index of the current hour in the hourly series, matched on "YYYY-MM-DDTHH".
    let now = w.hourly.time.findIndex((t) => t.startsWith(w.current.time.slice(0, 13)));
    if (now < 0) now = 0;

    // 15-minute rain starting at the current step; current.time is on the same 15-minute grid
    let nextRain = null;
    const m15 = w.minutely_15;
    if (m15?.time?.length) {
      const start = Math.max(0, m15.time.findLastIndex((t) => t <= w.current.time));
      nextRain = {
        time: m15.time.slice(start, start + RAIN_STEPS),
        mm: m15.precipitation.slice(start, start + RAIN_STEPS).map((mm) => mm ?? 0),
      };
    }

    const body = {
      updatedAt: new Date().toISOString(),
      city: place.name,
      country: place.country,
      latitude: place.latitude,
      longitude: place.longitude,
      timezone: w.timezone,
      current: {
        temperature: w.current.temperature_2m,
        feelsLike: w.current.apparent_temperature,
        humidity: w.current.relative_humidity_2m,
        windSpeed: w.current.wind_speed_10m,
        windDirection: w.current.wind_direction_10m,   // degrees the wind comes FROM, 0 = north
        rain: w.current.precipitation,                  // mm in the current hour
        uv: w.hourly.uv_index[now],
        pressure: w.hourly.pressure_msl[now],
        code: w.current.weather_code,
        isDay: w.current.is_day === 1,
        description: describe(w.current.weather_code),
      },
      rainNext24h: w.hourly.precipitation.slice(now, now + 24).reduce((sum, mm) => sum + (mm || 0), 0),
      air: airData?.current?.us_aqi != null
        ? { aqi: airData.current.us_aqi, pm25: airData.current.pm2_5 }
        : null,
      alerts: buildAlerts(w.hourly, now),
      nextRain,   // { time: [...], mm: [...] } per 15 minutes, or null
      hourly: w.hourly.time.slice(now, now + 12).map((time, i) => {
        const h = now + i;
        return {
          time,
          temp: w.hourly.temperature_2m[h],
          feelsLike: w.hourly.apparent_temperature[h],
          code: w.hourly.weather_code[h],
          description: describe(w.hourly.weather_code[h]),
          isDay: w.hourly.is_day[h] === 1,
          humidity: w.hourly.relative_humidity_2m[h],
          windSpeed: w.hourly.wind_speed_10m[h],
          rainChance: w.hourly.precipitation_probability[h],
          rain: w.hourly.precipitation[h],
          uv: w.hourly.uv_index[h],
          pressure: w.hourly.pressure_msl[h],
        };
      }),
      // 168 hours = 7 days.
      chart: {
        time: w.hourly.time.slice(0, 168),
        humidity: w.hourly.relative_humidity_2m.slice(0, 168),
        uv: w.hourly.uv_index.slice(0, 168),
        rain: w.hourly.precipitation.slice(0, 168),
        pressure: w.hourly.pressure_msl.slice(0, 168),
      },
      forecast: w.daily.time.map((date, i) => ({
        date,
        max: w.daily.temperature_2m_max[i],
        min: w.daily.temperature_2m_min[i],
        code: w.daily.weather_code[i],
        description: describe(w.daily.weather_code[i]),
      })),
      sun: { sunrise: w.daily.sunrise[0], sunset: w.daily.sunset[0] },
    };
    weatherCache.set(key, body);
    res.json(body);
  } catch (err) {
    console.error(err);
    const upstream = err instanceof UpstreamError;
    res.status(upstream ? 502 : 500).json({
      error: "Could not fetch weather. Try again.",
      detail: upstream ? err.message : undefined,   // the weather service's own reason, safe to show
    });
  }
});

module.exports = router;
