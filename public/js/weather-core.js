// Weather logic shared by the browser and the server: asks Open-Meteo for the forecast and
// air quality and shapes the answer the pages use (current conditions, hourly, chart data,
// 10-day forecast, alerts, rain for the next 2 hours).
//
// The browser calls Open-Meteo directly, so each visitor uses their own free daily allowance.
// (A hosting server shares its internet address with many other apps, and that shared
// allowance can run out.) The server's /api/weather uses the same code as a backup.
//
// Browser: window.WeatherCore   Node: require("../public/js/weather-core.js")

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.WeatherCore = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const RAIN_STEPS = 8;   // 8 x 15 minutes = the next 2 hours

  // ---------- Weather codes (WMO, as used by Open-Meteo) ----------
  const WEATHER_CODES = {
    0: "Clear sky", 1: "Mainly clear", 2: "Partly cloudy", 3: "Overcast",
    45: "Fog", 48: "Fog", 51: "Light drizzle", 53: "Drizzle", 55: "Heavy drizzle",
    56: "Freezing drizzle", 57: "Freezing drizzle", 61: "Light rain", 63: "Rain", 65: "Heavy rain",
    66: "Freezing rain", 67: "Freezing rain", 71: "Light snow", 73: "Snow", 75: "Heavy snow", 77: "Snow grains",
    80: "Rain showers", 81: "Rain showers", 82: "Violent showers", 85: "Snow showers", 86: "Heavy snow showers",
    95: "Thunderstorm", 96: "Thunderstorm with hail", 99: "Thunderstorm with hail",
  };
  const describe = (code) => WEATHER_CODES[code] || "Unknown";

  // ---------- Alerts for the next 24 hours ----------
  // Each alert: { type, level: "warning" | "advisory", title, from, peak }
  //   from: first hour (local ISO time) the condition appears
  //   peak: the worst value in that period (mm/h, km/h or °C), or null; the page formats it
  // Thresholds are rough, general-purpose values, not an official warning service.
  const max = (hours, key) => Math.max(...hours.map((h) => h[key]));
  const min = (hours, key) => Math.min(...hours.map((h) => h[key]));
  const ALERT_RULES = [
    { type: "storm",    level: "warning",  title: "Thunderstorms expected", match: (h) => [95, 96, 99].includes(h.code) },
    { type: "freezing", level: "warning",  title: "Freezing rain",          match: (h) => [56, 57, 66, 67].includes(h.code) },
    { type: "rain",     level: "warning",  title: "Heavy rain",             match: (h) => h.rain >= 7.6 || [65, 82].includes(h.code), peak: (hs) => max(hs, "rain") },
    { type: "snow",     level: "warning",  title: "Heavy snow",             match: (h) => [75, 86].includes(h.code) },
    { type: "wind",     level: "advisory", title: "Strong winds",           match: (h) => h.gust >= 60, peak: (hs) => max(hs, "gust") },
    { type: "heat",     level: "warning",  title: "Extreme heat",           match: (h) => h.feelsLike >= 40, peak: (hs) => max(hs, "feelsLike") },
    { type: "cold",     level: "warning",  title: "Extreme cold",           match: (h) => h.feelsLike <= -20, peak: (hs) => min(hs, "feelsLike") },
  ];

  // hourly: Open-Meteo `hourly` object; now: index of the current hour
  function buildAlerts(hourly, now) {
    const hours = [];
    for (let i = now; i < Math.min(now + 24, hourly.time.length); i++) {
      hours.push({
        time: hourly.time[i],
        code: hourly.weather_code[i],
        rain: hourly.precipitation[i] ?? 0,
        gust: hourly.wind_gusts_10m?.[i] ?? 0,
        feelsLike: hourly.apparent_temperature[i] ?? 0,
      });
    }
    const alerts = [];
    for (const rule of ALERT_RULES) {
      const matching = hours.filter(rule.match);
      if (!matching.length) continue;
      alerts.push({ type: rule.type, level: rule.level, title: rule.title, from: matching[0].time,
        peak: rule.peak ? rule.peak(matching) : null });
    }
    return alerts;
  }

  // ---------- Open-Meteo requests ----------
  const forecastUrl = (lat, lon) =>
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,wind_direction_10m,` +
    `weather_code,is_day,precipitation` +
    `&hourly=temperature_2m,weather_code,relative_humidity_2m,uv_index,precipitation,pressure_msl,` +
    `apparent_temperature,wind_speed_10m,precipitation_probability,is_day,wind_gusts_10m` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,daylight_duration,` +
    `precipitation_sum,precipitation_probability_max` +
    // 15-minute data; outside Europe and North America it is interpolated from hourly models
    `&minutely_15=precipitation&forecast_minutely_15=${RAIN_STEPS + 2}` +
    `&forecast_days=10&timezone=auto`;
  const airUrl = (lat, lon) =>
    `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=us_aqi,pm2_5`;
  const geocodeUrl = (name, count) =>
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=${count}`;

  // Open-Meteo reports problems as { error: true, reason: "..." }; those become an Error
  // marked `upstream`, with the service's own reason in the message.
  async function getJson(url, { timeoutMs = 10000 } = {}) {
    // A plain timer rather than AbortSignal.timeout, which older iPhones lack.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const response = await fetch(url, { signal: controller.signal }).finally(() => clearTimeout(timer));
    const body = await response.json().catch(() => null);
    if (!response.ok || !body || body.error) {
      const err = new Error(`Open-Meteo ${response.status}: ${body?.reason || "unexpected answer"}`);
      err.upstream = true;
      throw err;
    }
    return body;
  }

  // Up to `count` places matching a name: [{ name, region, country, latitude, longitude }]
  async function searchPlaces(name, count = 8) {
    const data = await getJson(geocodeUrl(name, count));
    return (data.results || []).map((r) => ({
      name: r.name, region: r.admin1 || "", country: r.country || "", latitude: r.latitude, longitude: r.longitude,
    }));
  }

  // ---------- The full weather answer ----------
  // place: { name, country, latitude, longitude }; w: forecast response; air: air-quality response or null
  function buildWeather(place, w, air) {
    // Index of the current hour in the hourly series, matched on "YYYY-MM-DDTHH"
    let now = w.hourly.time.findIndex((t) => t.startsWith(w.current.time.slice(0, 13)));
    if (now < 0) now = 0;

    // 15-minute rain starting at the current step; current.time is on the same 15-minute grid
    let nextRain = null;
    const m15 = w.minutely_15;
    if (m15?.time?.length) {
      const start = Math.max(0, m15.time.filter((t) => t <= w.current.time).length - 1);   // times are in order
      nextRain = {
        time: m15.time.slice(start, start + RAIN_STEPS),
        mm: m15.precipitation.slice(start, start + RAIN_STEPS).map((mm) => mm ?? 0),
      };
    }

    // When this data was current. Open-Meteo's current.time is the city's local time at the start of
    // the current 15-minute step; +15 minutes, capped at now, also dates an answer saved for offline use.
    const stepUtc = Date.parse(`${w.current.time}:00Z`) - (w.utc_offset_seconds || 0) * 1000;
    const updatedAt = new Date(Number.isFinite(stepUtc) ? Math.min(Date.now(), stepUtc + 15 * 60 * 1000) : Date.now());

    const h = w.hourly;
    return {
      updatedAt: updatedAt.toISOString(),
      city: place.name,
      country: place.country || "",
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
        uv: h.uv_index[now],
        pressure: h.pressure_msl[now],
        code: w.current.weather_code,
        isDay: w.current.is_day === 1,
        description: describe(w.current.weather_code),
      },
      rainNext24h: h.precipitation.slice(now, now + 24).reduce((sum, mm) => sum + (mm || 0), 0),
      air: air?.current?.us_aqi != null ? { aqi: air.current.us_aqi, pm25: air.current.pm2_5 } : null,
      alerts: buildAlerts(h, now),
      nextRain,   // { time: [...], mm: [...] } per 15 minutes, or null
      hourly: h.time.slice(now, now + 12).map((time, i) => {
        const k = now + i;
        return {
          time,
          temp: h.temperature_2m[k],
          feelsLike: h.apparent_temperature[k],
          code: h.weather_code[k],
          description: describe(h.weather_code[k]),
          isDay: h.is_day[k] === 1,
          humidity: h.relative_humidity_2m[k],
          windSpeed: h.wind_speed_10m[k],
          rainChance: h.precipitation_probability[k],
          rain: h.precipitation[k],
          uv: h.uv_index[k],
          pressure: h.pressure_msl[k],
        };
      }),
      // 168 hours = 7 days, starting at midnight today
      chart: {
        time: h.time.slice(0, 168),
        humidity: h.relative_humidity_2m.slice(0, 168),
        uv: h.uv_index.slice(0, 168),
        rain: h.precipitation.slice(0, 168),
        pressure: h.pressure_msl.slice(0, 168),
      },
      forecast: w.daily.time.map((date, i) => ({
        date,
        max: w.daily.temperature_2m_max[i],
        min: w.daily.temperature_2m_min[i],
        code: w.daily.weather_code[i],
        description: describe(w.daily.weather_code[i]),
        rain: w.daily.precipitation_sum?.[i] ?? null,                    // mm for the day
        rainChance: w.daily.precipitation_probability_max?.[i] ?? null,  // highest hourly chance, %
      })),
      sun: {
        sunrise: w.daily.sunrise[0],
        sunset: w.daily.sunset[0],
        daylight: Math.round((w.daily.daylight_duration?.[0] ?? 0) / 60),   // minutes
      },
    };
  }

  // Weather for a city name, or for exact coordinates when `place` has lat/lon.
  // Resolves to the full answer; rejects with err.notFound for an unknown name.
  async function fetchWeather(city, place) {
    let p;
    if (place && Number.isFinite(place.lat) && Number.isFinite(place.lon)) {
      p = { name: city, country: place.country || "", latitude: place.lat, longitude: place.lon };
    } else {
      const [first] = await searchPlaces(city, 1);
      if (!first) {
        const err = new Error(`City "${city}" not found.`);
        err.notFound = true;
        throw err;
      }
      p = first;
    }
    const [w, air] = await Promise.all([
      getJson(forecastUrl(p.latitude, p.longitude)),
      getJson(airUrl(p.latitude, p.longitude), { timeoutMs: 5000 }).catch(() => null),
    ]);
    return buildWeather(p, w, air);
  }

  // Short current weather for several places in one request: one entry per place, or null
  async function fetchSummaries(places) {
    if (!places.length) return [];
    const url = `https://api.open-meteo.com/v1/forecast` +
      `?latitude=${places.map((p) => p.latitude).join(",")}&longitude=${places.map((p) => p.longitude).join(",")}` +
      `&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min` +
      `&forecast_days=1&timezone=auto`;
    const data = await getJson(url);
    const list = Array.isArray(data) ? data : [data];   // a single place returns an object, not an array
    return places.map((_, i) => {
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
  }

  return { describe, buildAlerts, buildWeather, fetchWeather, fetchSummaries, searchPlaces, getJson };
});
