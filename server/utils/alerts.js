// Builds simple weather alerts from Open-Meteo hourly data for the next 24 hours.
// Each alert: { type, level: "warning" | "advisory", title, from, peak }
//   from: first hour (local ISO time) the condition appears
//   peak: the worst value in that period (mm/h, km/h or °C), or null; the browser formats it
// Thresholds are rough, general-purpose values, not an official warning service.

const max = (hours, key) => Math.max(...hours.map((h) => h[key]));
const min = (hours, key) => Math.min(...hours.map((h) => h[key]));

const RULES = [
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
  for (const rule of RULES) {
    const matching = hours.filter(rule.match);
    if (!matching.length) continue;
    alerts.push({
      type: rule.type,
      level: rule.level,
      title: rule.title,
      from: matching[0].time,
      peak: rule.peak ? rule.peak(matching) : null,
    });
  }
  return alerts;
}

module.exports = { buildAlerts };
