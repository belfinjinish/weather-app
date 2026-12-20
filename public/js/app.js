// Frontend controller: hash router (home, dashboard, map, compare, settings), weather loading and
// rendering, search autocomplete and voice search, shared links, saved cities, settings and theme.
// Depends on WeatherCore (weather-core.js), Icons (icons.js), window.WeatherBackground and window.WeatherMap (map.js).

const $ = (id) => document.getElementById(id);

// ---------- State ----------
const state = {
  data: null,        // last weather answer (see weather-core.js)
  unit: localStorage.getItem("unit") === "F" ? "F" : "C",
  metric: "humidity",// selected chart tab
  days: 3,           // 3 | 10 forecast days
  hour: 0,           // selected hourly pill index (0 = now)
};

// ---------- Helpers ----------
const iconFor = (code, isDay = true) => Icons.weather(code, isDay);

// Wind speed in km/h for Celsius, mph for Fahrenheit
function wind(kmh) {
  return state.unit === "C"
    ? { value: Math.round(kmh), unit: "km/h" }
    : { value: Math.round(kmh * 0.621371), unit: "mph" };
}

// Celsius to the selected unit, with an explicit + sign for positive values
function temp(c) {
  const v = Math.round(state.unit === "C" ? c : (c * 9) / 5 + 32);
  return (v > 0 ? "+" : "") + v + "°";
}

// "2026-12-19T14:30" -> "2:30 pm". Parses the string directly so the city's local time
// is not shifted into the browser's timezone.
function clock(iso, withMinutes = false) {
  const h = parseInt(iso.slice(11, 13), 10);
  const m = iso.slice(14, 16);
  const hour = (h % 12 || 12) + (withMinutes ? ":" + m : "");
  return `${hour} ${h < 12 ? "am" : "pm"}`;
}

const weekday = (iso) => new Date(iso.slice(0, 10) + "T00:00:00").toLocaleDateString("en-US", { weekday: "short" });

function showMessage(text, isError = false) {
  const el = $("message");
  el.textContent = text;
  el.className = isError ? "message error" : "message";
  el.hidden = false;
}
const hideMessage = () => ($("message").hidden = true);

// ---------- Render ----------
function renderCurrent(d) {
  $("big-icon").innerHTML = iconFor(d.current.code, d.current.isDay);
  $("city").textContent = d.city;
  $("country").textContent = d.country;
  $("temp").textContent = temp(d.current.temperature);
  $("humidity").textContent = d.current.humidity + "%";

  const w = wind(d.current.windSpeed);
  $("wind").innerHTML = `${w.value}<small style="font-size:.9rem;color:var(--muted)">${w.unit}</small>`;

  $("hourly").innerHTML = d.hourly
    .map(
      (h, i) => `
      <button type="button" class="hour ${i === state.hour ? "selected" : ""}" data-index="${i}"
              aria-pressed="${i === state.hour}">
        <span>${i === 0 ? "Now" : clock(h.time)}</span>
        <span class="h-icon">${iconFor(h.code, h.isDay !== false)}</span>
        <span>${Math.round(state.unit === "C" ? h.temp : (h.temp * 9) / 5 + 32)}°</span>
      </button>`
    )
    .join("");

  renderHourDetail(d);
}

function renderHourDetail(d) {
  const h = d.hourly[state.hour];
  if (!h) return;
  const title = state.hour === 0 ? "Now" : `${weekday(h.time)} ${clock(h.time)}`;
  const tile = (label, value) => `<div class="hd-tile"><span>${label}</span><strong>${value}</strong></div>`;
  const show = (v, format) => (v == null || Number.isNaN(v) ? "–" : format(v));
  const dayNight = h.isDay == null ? "" : ` · ${h.isDay ? "Day" : "Night"}`;

  $("hour-detail").innerHTML = `
    <div class="hd-head">
      <div class="hd-icon">${iconFor(h.code, h.isDay !== false)}</div>
      <div class="hd-name">
        <strong>${title}</strong>
        <span>${h.description || ""}${dayNight}</span>
      </div>
      <div class="hd-temp">${temp(h.temp)}</div>
    </div>
    <div class="hd-grid">
      ${tile("Feels like", show(h.feelsLike, temp))}
      ${tile("Humidity", show(h.humidity, (v) => `${v}%`))}
      ${tile("Wind", show(h.windSpeed, (v) => { const w = wind(v); return `${w.value} ${w.unit}`; }))}
      ${tile("Chance of rain", show(h.rainChance, (v) => `${v}%`))}
      ${tile("Rainfall", show(h.rain, (v) => `${v} mm`))}
      ${tile("UV index", show(h.uv, (v) => v.toFixed(1)))}
      ${tile("Pressure", show(h.pressure, (v) => `${Math.round(v)} hPa`))}
    </div>`;
}

$("hourly").addEventListener("click", (e) => {
  const pill = e.target.closest(".hour");
  if (!pill) return;
  state.hour = Number(pill.dataset.index);
  $("hourly").querySelectorAll(".hour").forEach((p, i) => {
    p.classList.toggle("selected", i === state.hour);
    p.setAttribute("aria-pressed", i === state.hour);
  });
  renderHourDetail(state.data);
});

function renderLocation(d) {
  $("loc-name").textContent = `${d.city}, ${d.country}`;
  $("loc-desc").textContent = d.current.description;
  $("loc-feels").textContent = `Feels like ${temp(d.current.feelsLike)}`;
  $("loc-lat").textContent = d.latitude.toFixed(2);
  $("loc-lon").textContent = d.longitude.toFixed(2);
}

// ---------- Home page ----------
function greetingFor(hour) {
  if (hour < 5) return "Good night";
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

// Temperature without the "+" sign, for the large home-page numbers
const deg = (c) => `${toUnit(c)}°`;

function renderHome(d) {
  const today = d.forecast[0];
  $("view-home").classList.remove("is-welcome");
  $("view-home").removeAttribute("aria-busy");
  $("hero-greeting").textContent = greetingFor(Math.floor(cityMinutes(d.timezone) / 60));   // the city's time of day
  // A locate mark shows the city came from the visitor's own position
  $("hero-city").innerHTML = (d.mine ? `<span class="hero-pin" title="Your location">${Icons.ui("locate")}</span>` : "") + esc(d.city);
  $("hero-temp").textContent = deg(d.current.temperature);
  $("hero-desc").textContent = d.current.description;
  $("hero-range").textContent = today ? `H:${deg(today.max)}  L:${deg(today.min)}` : "";
  renderPills(d);
  renderNextRain(d);
  renderTips(d);
  renderHealth(d);
  renderTiles(d);
  updateFreshness();
}

// Grey placeholder shapes while the weather loads, in the same layout as the real content
function renderHomeSkeleton(note = "Loading weather…") {
  const bar = (cls) => `<span class="skel ${cls}"></span>`;
  $("view-home").classList.remove("is-welcome");
  $("view-home").setAttribute("aria-busy", "true");
  $("hero-greeting").textContent = note;
  $("hero-city").innerHTML = bar("skel-city");
  $("hero-temp").innerHTML = bar("skel-temp");
  $("hero-desc").innerHTML = bar("skel-desc");
  $("hero-range").innerHTML = bar("skel-range");
  $("hero-updated").textContent = "";
  $("panel-hourly").innerHTML = `<div class="pill skel"></div>`.repeat(12);
  $("panel-weekly").innerHTML = `<div class="pill skel"></div>`.repeat(10);
  $("rain-next").hidden = true;
  $("tips-section").hidden = true;
  $("health-section").hidden = true;
  $("alerts").hidden = true;
  const tile = (cls = "") =>
    `<div class="card tile ${cls}">${bar("skel-head")}${bar("skel-value")}${bar("skel-sub")}</div>`;
  $("tiles").innerHTML = tile("tile-wide") + tile().repeat(7);
}

// Before any city has loaded, Home asks the visitor to choose one
function showWelcome() {
  $("view-home").classList.add("is-welcome");
  $("view-home").removeAttribute("aria-busy");
  $("alerts").hidden = true;
}

// ---------- Home: rain in the next 2 hours ----------
const RAIN_WET = 0.1;   // mm per 15 minutes that counts as rain
// Intensity from the hourly rate (mm/h): light < 2.5, moderate < 7.6, heavy above
const rainWord = (mmPer15) => (mmPer15 * 4 >= 7.6 ? "Heavy rain" : mmPer15 * 4 >= 2.5 ? "Moderate rain" : "Light rain");

function rainHeadline(mm, step) {
  const wet = mm.map((v) => v >= RAIN_WET);
  const hours = (mm.length * step) / 60;
  if (!wet.includes(true)) return `No rain expected in the next ${hours} hours`;
  const word = rainWord(Math.max(...mm));
  if (wet[0]) {
    const stop = wet.indexOf(false);
    return stop < 0 ? `${word} for at least the next ${hours} hours` : `${word} now, stopping in about ${stop * step} min`;
  }
  return `${word} starting in about ${wet.indexOf(true) * step} min`;
}

function renderNextRain(d) {
  const box = $("rain-next");
  const r = d.nextRain;
  if (!r || !r.mm.length) { box.hidden = true; return; }
  const step = 15;
  const headline = rainHeadline(r.mm, step);
  const dry = !r.mm.some((v) => v >= RAIN_WET);

  // A dry forecast is a single line; bars only appear when there is rain to show
  let chart = "";
  if (!dry) {
    const label = (i) => (i === 0 ? "Now" : i * step < 60 ? `${i * step} min` : `${Math.floor((i * step) / 60)} h${(i * step) % 60 ? " " + ((i * step) % 60) : ""}`);
    const bars = r.mm.map((mm, i) => {
      const height = mm >= RAIN_WET ? Math.max(10, Math.min(100, ((mm * 4) / 10) * 100)) : 3;   // 10 mm/h fills the bar
      return `<div class="rain-bar ${mm >= RAIN_WET ? "wet" : ""}" title="${label(i)}: ${mm} mm"><i style="height:${height.toFixed(0)}%"></i></div>`;
    }).join("");
    const axis = r.mm.map((_, i) => `<span>${i % 2 === 0 ? label(i) : ""}</span>`).join("");
    chart = `<div class="rain-chart" role="img" aria-label="${headline}">
        <div class="rain-bars">${bars}</div>
        <div class="rain-axis" aria-hidden="true">${axis}</div>
      </div>`;
  }

  box.classList.toggle("dry", dry);
  box.innerHTML = `
    <div class="rain-head">
      <span class="rain-icon">${Icons.ui("rain")}</span>
      <div><strong>${headline}</strong><small>Next 2 hours, in 15-minute steps</small></div>
    </div>${chart}`;
  box.hidden = false;
}

// ---------- Home: today's tips ----------
// Plain-language advice from the next 12 hours. Most important first; at most 4 are shown.
// warn: true marks a tip about something unpleasant (rain, poor air, strong sun, wind).
// Clothing for a feels-like temperature in °C (also used by ask.js)
const wearFor = (f) => f <= 0 ? "a warm coat, hat and gloves" : f < 10 ? "a warm jacket" : f < 18 ? "a light jacket or a sweater"
  : f < 26 ? "a T-shirt; it's comfortable out" : "light, loose clothes and drink plenty of water";

function buildTips(d) {
  const c = d.current;
  const next = d.hourly;                 // the next 12 hours, [0] = now
  const tips = [];
  const at = (h, i) => (i === 0 ? "now" : `around ${clock(h.time).toUpperCase()}`);

  // Rain: the first hour likely to be wet
  const wetIndex = next.findIndex((h) => h.rainChance >= 50 || h.rain >= 0.5);
  const maxChance = Math.max(...next.map((h) => h.rainChance ?? 0));
  if (wetIndex >= 0) {
    const h = next[wetIndex];
    tips.push({ icon: "umbrella", warn: true, title: "Take an umbrella",
      text: `Rain is likely ${at(h, wetIndex)} (${h.rainChance}% chance).` });
  }

  // Strong sun: hours still ahead today with UV 6 or more (chart data starts at midnight)
  const strongSun = d.chart.time
    .map((time, i) => ({ time, uv: d.chart.uv[i] }))
    .slice(0, 24)
    .filter((h) => h.uv >= 6 && h.time >= next[0].time);
  if (strongSun.length) {
    const peak = Math.max(...strongSun.map((h) => h.uv));
    const until = strongSun[strongSun.length - 1].time.slice(0, 11) +
      String(parseInt(strongSun[strongSun.length - 1].time.slice(11, 13), 10) + 1).padStart(2, "0") + ":00";
    tips.push({ icon: "uv", warn: true, title: "Use sunscreen",
      text: `UV is high until ${clock(until).toUpperCase()} (up to ${Math.round(peak)}). Wear a hat and sunglasses.` });
  }

  if (c.windSpeed >= 30) {
    const w = wind(c.windSpeed);
    tips.push({ icon: "wind", warn: true, title: "It's windy",
      text: `Winds of ${w.value} ${w.unit}. Hold on to hats and umbrellas.` });
  }

  // What to wear, from the feels-like temperature
  const f = c.feelsLike;
  tips.push({ icon: "shirt", title: "What to wear", text: `Feels like ${deg(f)}. Wear ${wearFor(f)}.` });

  // Best time to be outside: dry hours, feels-like closest to 22 °C, daylight preferred
  const candidates = next
    .map((h, i) => ({ h, i, score: Math.abs(h.feelsLike - 22) + (h.isDay ? 0 : 6) }))
    .filter(({ h }) => (h.rainChance ?? 0) < 40);
  if (candidates.length) {
    const best = candidates.reduce((a, b) => (b.score < a.score ? b : a));
    tips.push({ icon: "walk", title: "Best time to go out",
      text: `${best.i === 0 ? "Right now" : clock(best.h.time).toUpperCase()}: feels like ${deg(best.h.feelsLike)}, ${best.h.rainChance ?? 0}% chance of rain.` });
  }

  if (wetIndex < 0 && maxChance < 30) {
    tips.push({ icon: "umbrella", title: "No umbrella needed", text: "It should stay dry for the next 12 hours." });
  }

  return tips.slice(0, 4);
}

function renderTips(d) {
  const tips = buildTips(d);
  $("tips-section").hidden = tips.length === 0;
  $("tips").innerHTML = tips.map((t) => `
    <div class="card advice ${t.warn ? "warn" : ""}">
      <span class="advice-icon">${Icons.ui(t.icon)}</span>
      <div><strong>${t.title}</strong><p>${t.text}</p></div>
    </div>`).join("");
}

// ---------- Home: health today ----------
// Advice from air quality (US AQI, following the US EPA guidance) and the feels-like
// temperature over the next 12 hours. `for` lists the people most affected.
const SENSITIVE = ["Asthma", "Heart or lung disease", "Children", "Older adults"];

function buildHealth(d) {
  const items = [];
  const aqi = d.air?.aqi;

  if (aqi > 200) {
    items.push({ icon: "air", warn: true, title: "Unhealthy air for everyone",
      text: `AQI ${aqi}. Stay indoors with windows closed if you can. Outside, wear a well-fitting N95 mask.`,
      for: ["Everyone"] });
  } else if (aqi > 150) {
    items.push({ icon: "air", warn: true, title: "Limit time outdoors",
      text: `AQI ${aqi}. Everyone should cut down hard outdoor exercise. Sensitive groups should avoid it and keep medicines close.`,
      for: ["Everyone", ...SENSITIVE] });
  } else if (aqi > 100) {
    items.push({ icon: "air", warn: true, title: "Take care if you have asthma",
      text: `AQI ${aqi}. Sensitive groups should take it easy outdoors. Keep a reliever inhaler with you.`,
      for: SENSITIVE });
  } else if (aqi > 50) {
    items.push({ icon: "air", title: "Air is moderate",
      text: `AQI ${aqi}. Fine for most people. If your breathing is very sensitive, choose lighter outdoor exercise.`,
      for: ["Asthma"] });
  }

  const feels = d.hourly.map((h) => h.feelsLike);
  const hottest = Math.max(...feels), coldest = Math.min(...feels);
  if (hottest >= 40) {
    items.push({ icon: "feels", warn: true, title: "Dangerous heat",
      text: `Feels like up to ${deg(hottest)}. Stay in the shade or indoors at midday, drink water often and check on people who live alone.`,
      for: ["Older adults", "Babies and children", "Heart disease", "Outdoor workers"] });
  } else if (hottest >= 32) {
    items.push({ icon: "feels", warn: true, title: "Hot: drink water",
      text: `Feels like up to ${deg(hottest)}. Drink water before you feel thirsty and take breaks in the shade.`,
      for: ["Older adults", "Babies and children", "Outdoor workers"] });
  }
  if (coldest <= 0) {
    items.push({ icon: "feels", warn: true, title: coldest <= -10 ? "Very cold air" : "Cold air",
      text: `Feels like down to ${deg(coldest)}. Cold air can set off asthma: cover your nose and mouth with a scarf, and dress in layers.`,
      for: ["Asthma", "Older adults", "Babies"] });
  }

  if (!items.length) {
    items.push({ icon: "heart", ok: true, title: "No health concerns",
      text: d.air
        ? `Clean air (AQI ${aqi}) and comfortable temperatures. A good day to be active outside.`
        : "Comfortable temperatures. Air quality data is not available for this place." });
  }
  return items;
}

function renderHealth(d) {
  $("health-section").hidden = false;
  $("health").innerHTML = buildHealth(d).map((t) => `
    <div class="card advice ${t.warn ? "warn" : ""} ${t.ok ? "ok" : ""}">
      <span class="advice-icon">${Icons.ui(t.icon)}</span>
      <div>
        <strong>${t.title}</strong><p>${t.text}</p>
        ${t.for ? `<div class="advice-for" aria-label="Most affected">${t.for.map((w) => `<span>${w}</span>`).join("")}</div>` : ""}
      </div>
    </div>`).join("");
}

// ---------- Weather alerts ----------
// weather-core.js decides which alerts apply; the wording and units are formatted here
const ALERT_INFO = {
  storm:    { icon: () => iconFor(95), text: () => "Stay indoors during lightning and avoid open areas." },
  freezing: { icon: () => iconFor(67), text: () => "Roads and paths may become icy." },
  rain:     { icon: () => iconFor(65), text: (p) => `Up to ${p.toFixed(1)} mm in an hour. Flooding is possible in low areas.` },
  snow:     { icon: () => iconFor(75), text: () => "Travel may be difficult." },
  wind:     { icon: () => Icons.ui("wind"), text: (p) => { const w = wind(p); return `Gusts up to ${w.value} ${w.unit}. Secure loose objects.`; } },
  heat:     { icon: () => Icons.ui("feels"), text: (p) => `Feels like up to ${deg(p)}. Drink water and avoid the midday sun.` },
  cold:     { icon: () => Icons.ui("feels"), text: (p) => `Feels like down to ${deg(p)}. Cover exposed skin.` },
};

// "now", "from 4 AM today", "from 2 AM tomorrow" (alerts cover the next 24 hours)
function alertWhen(iso, d) {
  const nowHour = d.hourly[0]?.time || "";
  if (iso === nowHour) return "Now";
  return `From ${clock(iso).toUpperCase()} ${iso.slice(0, 10) === nowHour.slice(0, 10) ? "today" : "tomorrow"}`;
}

// A dismissed alert stays hidden for the rest of the visit. The key uses the day, not the hour,
// so it does not come back each hour while the condition lasts.
const alertKey = (d, a) => `${d.latitude},${d.longitude}|${a.type}|${a.from.slice(0, 10)}`;
function readDismissed() {
  try { return JSON.parse(sessionStorage.getItem("dismissedAlerts")) || []; } catch { return []; }
}

function renderAlerts(d) {
  const dismissed = readDismissed();
  const list = (d.alerts || []).filter((a) => ALERT_INFO[a.type] && !dismissed.includes(alertKey(d, a)));
  const box = $("alerts");
  box.hidden = list.length === 0;
  box.innerHTML = list.map((a) => `
    <div class="alert alert-${a.level}">
      <span class="alert-icon" aria-hidden="true">${ALERT_INFO[a.type].icon()}</span>
      <div class="alert-text">
        <strong>${esc(a.title)}</strong><span class="alert-when">${alertWhen(a.from, d)}</span>
        <small>${ALERT_INFO[a.type].text(a.peak)}</small>
      </div>
      <button type="button" class="alert-close" data-dismiss="${esc(alertKey(d, a))}" aria-label="Dismiss: ${esc(a.title)}">${Icons.ui("close")}</button>
    </div>`).join("");
}

$("alerts").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-dismiss]");
  if (!btn) return;
  sessionStorage.setItem("dismissedAlerts", JSON.stringify([...readDismissed(), btn.dataset.dismiss]));
  renderAlerts(state.data);
});

// ---------- Home: forecast pills ----------
function renderPills(d) {
  $("panel-hourly").innerHTML = d.hourly
    .map((h, i) => `
      <div class="pill ${i === 0 ? "now" : ""}">
        <span class="pill-time">${i === 0 ? "Now" : clock(h.time).toUpperCase()}</span>
        <span class="pill-icon">${iconFor(h.code, h.isDay !== false)}</span>
        <span class="pill-chance">${h.rainChance >= 20 ? h.rainChance + "%" : ""}</span>
        <span class="pill-temp">${deg(h.temp)}</span>
      </div>`)
    .join("");

  $("panel-weekly").innerHTML = d.forecast
    .map((f, i) => `
      <div class="pill ${i === 0 ? "now" : ""}">
        <span class="pill-time">${i === 0 ? "Today" : weekday(f.date)}</span>
        <span class="pill-icon">${iconFor(f.code)}</span>
        <span class="pill-chance"></span>
        <span class="pill-temp">${deg(f.max)}<small>${deg(f.min)}</small></span>
      </div>`)
    .join("");
}

function selectTab(name) {
  for (const t of ["hourly", "weekly"]) {
    const on = t === name;
    $(`tab-${t}`).setAttribute("aria-selected", String(on));
    $(`tab-${t}`).tabIndex = on ? 0 : -1;
    $(`panel-${t}`).hidden = !on;
  }
}
$("tab-hourly").addEventListener("click", () => selectTab("hourly"));
$("tab-weekly").addEventListener("click", () => selectTab("weekly"));
$("tab-weekly").parentElement.addEventListener("keydown", (e) => {   // arrow keys switch tabs
  if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
  const next = $("tab-hourly").getAttribute("aria-selected") === "true" ? "weekly" : "hourly";
  selectTab(next);
  $(`tab-${next}`).focus();
});

// ---------- Home: detail tiles ----------
// Each band covers values below its limit: US AQI 0-50 Good, 51-100 Moderate; UV 0-2 Low, 3-5 Moderate
const AQI_LEVELS = [
  [51, "Good"], [101, "Moderate"], [151, "Unhealthy for sensitive groups"],
  [201, "Unhealthy"], [301, "Very unhealthy"], [Infinity, "Hazardous"],
];
const UV_LEVELS = [[3, "Low"], [6, "Moderate"], [8, "High"], [11, "Very high"], [Infinity, "Extreme"]];
const levelFor = (table, v) => table.find(([limit]) => Math.round(v) < limit)[1];
const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const compassFor = (degrees) => COMPASS[Math.round(degrees / 45) % 8];

// Colour scale bar with a marker at fraction 0..1
const scaleBar = (cls, fraction) =>
  `<div class="scale ${cls}"><i style="left:${(Math.min(1, Math.max(0, fraction)) * 100).toFixed(1)}%"></i></div>`;

// Minutes since midnight in the city's own timezone
function cityMinutes(tz) {
  const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .format(new Date()).split(":").map(Number);
  return h * 60 + m;
}

// The city's local date and time as "YYYY-MM-DDTHH:MM", the same form as Open-Meteo's sun times.
// Comparing whole date-times keeps sunsets after midnight and polar summers correct.
function cityNowIso(tz) {
  const p = {};
  new Intl.DateTimeFormat("en-GB", {
    timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date()).forEach((part) => (p[part.type] = part.value));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
const isoMs = (iso) => Date.parse(`${iso}:00Z`);
const isDaytime = (d, now = cityNowIso(d.timezone)) => now >= d.sun.sunrise && now < d.sun.sunset;
const daylightMinutes = (d) =>
  d.sun.daylight ?? Math.max(0, Math.round((isoMs(d.sun.sunset) - isoMs(d.sun.sunrise)) / 60000));

// Daylight arc: the sun dot sits at the share of daylight that has passed
function sunArc(progress) {
  const p = Math.min(1, Math.max(0, progress));
  const a = Math.PI * (1 - p);
  const x = 50 + 40 * Math.cos(a), y = 46 - 36 * Math.sin(a);
  return `<svg class="sun-arc" viewBox="0 0 100 52" aria-hidden="true">
      <line class="arc-horizon" x1="4" y1="46" x2="96" y2="46"/>
      <path class="arc-path" d="M10 46 A40 36 0 0 1 90 46"/>
      ${progress > 0 && progress < 1 ? `<circle class="arc-sun" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.5"/>` : ""}
    </svg>`;
}

// Compass with an arrow pointing where the wind blows to (it comes FROM windDirection)
function compass(direction, speedText) {
  return `<div class="compass" aria-hidden="true">
      <span class="c-n">N</span><span class="c-e">E</span><span class="c-s">S</span><span class="c-w">W</span>
      <svg viewBox="0 0 100 100"><g transform="rotate(${(direction + 180) % 360} 50 50)">
        <line x1="50" y1="90" x2="50" y2="12"/><path d="M41 22 50 10 59 22"/><circle cx="50" cy="90" r="3"/></g></svg>
      <strong>${speedText}</strong>
    </div>`;
}

function renderTiles(d) {
  const c = d.current;
  const tile = (icon, label, body, cls = "") =>
    `<div class="card tile ${cls}"><div class="tile-head"><span data-icon="${icon}"></span>${label}</div>${body}</div>`;

  const air = d.air
    ? `<div class="tile-value">${d.air.aqi} <span class="tile-level">${levelFor(AQI_LEVELS, d.air.aqi)}</span></div>
       ${scaleBar("scale-aqi", d.air.aqi / 300)}
       <div class="tile-sub">PM2.5: ${Math.round(d.air.pm25)} µg/m³ · US AQI</div>`
    : `<div class="tile-value muted">Not available</div><div class="tile-sub">Air quality data could not be loaded.</div>`;

  const uvPeak = Math.max(...d.chart.uv.slice(0, 24));
  const uv = `<div class="tile-value">${Math.round(c.uv)}</div>
    <div class="tile-level">${levelFor(UV_LEVELS, c.uv)}</div>
    ${scaleBar("scale-uv", c.uv / 11)}
    <div class="tile-sub">Peak today: ${Math.round(uvPeak)} (${levelFor(UV_LEVELS, uvPeak).toLowerCase()})</div>`;

  // Sunrise before dawn, sunset during the day, tomorrow's sunrise (approx.) after dusk
  const now = cityNowIso(d.timezone);
  const daytime = isDaytime(d, now);
  const span = isoMs(d.sun.sunset) - isoMs(d.sun.sunrise);
  const sun = `<div class="tile-value">${clock(daytime ? d.sun.sunset : d.sun.sunrise, true).toUpperCase()}</div>
    ${sunArc(span > 0 ? (isoMs(now) - isoMs(d.sun.sunrise)) / span : 0)}
    <div class="tile-sub">${daytime ? "Sunrise" : "Sunset"}: ${clock(daytime ? d.sun.sunrise : d.sun.sunset, true).toUpperCase()}</div>`;

  const w = wind(c.windSpeed);
  const windBody = `${compass(c.windDirection ?? 0, `${w.value}<small>${w.unit}</small>`)}
    <div class="tile-sub">From the ${compassFor(c.windDirection ?? 0)}</div>`;

  const rainBody = `<div class="tile-value">${c.rain ?? 0} mm</div>
    <div class="tile-level">in the last hour</div>
    <div class="tile-sub">${(d.rainNext24h ?? 0).toFixed(1)} mm expected in the next 24 h</div>`;

  const diff = c.feelsLike - c.temperature;
  const feels = `<div class="tile-value">${deg(c.feelsLike)}</div>
    <div class="tile-sub">${diff > 1.5 ? "Humidity makes it feel warmer." : diff < -1.5 ? "Wind makes it feel cooler." : "Similar to the actual temperature."}</div>`;

  const humid = `<div class="tile-value">${c.humidity}%</div>
    <div class="tile-sub">${c.humidity < 30 ? "Dry air." : c.humidity <= 60 ? "Comfortable." : "Humid — the air feels sticky."}</div>`;

  const pressure = `<div class="tile-value">${Math.round(c.pressure)} <small>hPa</small></div>
    <div class="tile-sub">${c.pressure < 1005 ? "Low — unsettled weather is likely." : c.pressure > 1022 ? "High — usually settled weather." : "Normal."}</div>`;

  $("tiles").innerHTML =
    tile("air", "Air quality", air, "tile-wide") +
    tile("uv", "UV index", uv) +
    tile("sunrise", daytime ? "Sunset" : "Sunrise", sun) +
    tile("wind", "Wind", windBody) +
    tile("rain", "Rainfall", rainBody) +
    tile("feels", "Feels like", feels) +
    tile("humidity", "Humidity", humid) +
    tile("pressure", "Pressure", pressure);
  $("tiles").querySelectorAll("[data-icon]").forEach((el) => { el.innerHTML = Icons.ui(el.dataset.icon); });
}

// Saved cities as large cards on the home page; same data as the dashboard row
function renderHomeCities() {
  const hint = $("home-cities-hint");
  if (!state.saved.length) {
    $("home-cities").innerHTML = `<p class="empty-note">No saved cities yet. Open a city and press <strong>☆ Save</strong> to pin it here.</p>`;
    hint.textContent = "";
    return;
  }
  hint.textContent = `${state.saved.length} saved`;
  $("home-cities").innerHTML = state.saved
    .map((c, i) => {
      const w = c.weather;
      return `
      <button type="button" class="card city-card" data-open="${i}">
        <span class="cc-icon">${w ? iconFor(w.code, w.isDay) : Icons.pin()}</span>
        <span class="cc-text">
          <strong>${esc(c.name)}</strong>
          <small>${esc(c.country)}</small>
        </span>
        <span class="cc-temp">${w ? `${toUnit(w.temperature)}°` : "–"}</span>
      </button>`;
    })
    .join("");
}

const POPULAR = [
  ["London", "United Kingdom", 51.5072, -0.1276], ["New York", "United States", 40.7128, -74.006],
  ["Tokyo", "Japan", 35.6762, 139.6503], ["Paris", "France", 48.8566, 2.3522],
  ["Dubai", "United Arab Emirates", 25.2048, 55.2708], ["Singapore", "Singapore", 1.3521, 103.8198],
  ["Sydney", "Australia", -33.8688, 151.2093], ["Mumbai", "India", 19.076, 72.8777],
];
$("popular").innerHTML = POPULAR
  .map(([name, country], i) => `<button type="button" class="pop-chip" data-popular="${i}">${name}<small>${country}</small></button>`)
  .join("");
$("popular").addEventListener("click", (e) => {
  const chip = e.target.closest("[data-popular]");
  if (!chip) return;
  const [name, country, lat, lon] = POPULAR[Number(chip.dataset.popular)];
  openCity(name, { lat, lon, country });
});
$("home-cities").addEventListener("click", (e) => {
  const card = e.target.closest("[data-open]");
  if (!card) return;
  const c = state.saved[Number(card.dataset.open)];
  openCity(c.name, { lat: c.latitude, lon: c.longitude, country: c.country });
});

// ---------- Live clock ----------
// The formatter is built once per timezone, since updateClock runs every second
function setupClock(d) {
  state.clockFmt = new Intl.DateTimeFormat("en-US", {
    timeZone: d.timezone,
    hourCycle: "h23",              // 24-hour; am/pm is formatted manually
    weekday: "long", day: "numeric", month: "long",
    hour: "numeric", minute: "2-digit", second: "2-digit",
    timeZoneName: "longOffset",    // e.g. "GMT+05:30", parsed below for the UTC offset
  });
  $("clock-tz").textContent = d.timezone.replace(/_/g, " ");
  updateClock();
}

function updateClock() {
  const d = state.data;
  if (!d || !state.clockFmt) return;

  const p = {};
  state.clockFmt.formatToParts(new Date()).forEach((part) => (p[part.type] = part.value));

  const h24 = parseInt(p.hour, 10) % 24;
  $("clock-hm").textContent = `${h24 % 12 || 12}:${p.minute}`;
  $("clock-sec").textContent = p.second;
  $("clock-ampm").textContent = h24 < 12 ? "AM" : "PM";
  $("clock-date").textContent = `${p.weekday}, ${p.day} ${p.month}`;

  const isDay = isDaytime(d);
  const dayNight = isDay ? "day" : "night";
  if ($("clock-icon").dataset.state !== dayNight) {
    $("clock-icon").dataset.state = dayNight;
    $("clock-icon").innerHTML = isDay ? Icons.sun() : Icons.moon();
  }

  // City offset relative to the viewer: "GMT+05:30" -> +330 minutes
  const m = /GMT([+-])(\d{1,2})(?::(\d{2}))?/.exec(p.timeZoneName);
  const cityOffset = m ? (m[1] === "-" ? -1 : 1) * (parseInt(m[2], 10) * 60 + parseInt(m[3] || "0", 10)) : 0;
  const diff = cityOffset - -new Date().getTimezoneOffset();
  const sign = cityOffset < 0 ? "-" : "+";
  const abs = Math.abs(cityOffset);
  const utc = `UTC${sign}${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;
  const gap = Math.abs(diff);
  const gapText = diff === 0
    ? "Same time as you"
    : `${Math.floor(gap / 60)}h${gap % 60 ? " " + (gap % 60) + "m" : ""} ${diff > 0 ? "ahead of" : "behind"} you`;
  $("clock-diff").textContent = `${utc} · ${gapText}`;
}

function renderForecast(d) {
  $("forecast-list").innerHTML = d.forecast
    .slice(0, state.days)
    .map((f, i) => {
      const date = new Date(f.date + "T00:00:00");
      const dayMonth = date.toLocaleDateString("en-GB", { day: "numeric", month: "short" });   // "19 Dec"
      return `
      <div class="f-row">
        <div class="f-icon">${iconFor(f.code)}</div>
        <div class="f-temp">${temp(f.max)}<small>/ ${temp(f.min)}</small></div>
        <div class="f-date"><strong>${dayMonth}</strong>${i === 0 ? "Today" : weekday(f.date)}</div>
      </div>`;
    })
    .join("");
}

function renderSun(d) {
  $("sunrise").textContent = clock(d.sun.sunrise, true);
  $("sunset").textContent = clock(d.sun.sunset, true);
  const mins = daylightMinutes(d);
  $("sun-note").textContent = `Daylight today: ${Math.floor(mins / 60)}h ${mins % 60}m`;
}

// ---------- Chart (hand-drawn SVG) ----------
const METRICS = {
  humidity: { key: "humidity", unit: "%",    min: 0,    max: 100 },
  uv:       { key: "uv",       unit: "",     min: 0,    max: null },
  rain:     { key: "rain",     unit: " mm",  min: 0,    max: null },
  pressure: { key: "pressure", unit: " hPa", min: null, max: null },
};

function drawChart() {
  const d = state.data;
  if (!d) return;
  const cfg = METRICS[state.metric];
  const values = d.chart[cfg.key];
  const times = d.chart.time;
  const n = values.length;

  const wrap = $("chart-wrap");
  const W = wrap.clientWidth || 600;
  const H = wrap.clientHeight || 230; // follows the CSS height so it scales on small screens
  const pad = { l: 42, r: 10, t: 14, b: 26 };
  const plotW = W - pad.l - pad.r;
  const plotH = H - pad.t - pad.b;

  // Y-axis range: fixed bounds from METRICS where set, otherwise derived from the data
  let min = cfg.min, max = cfg.max;
  const lo = Math.min(...values), hi = Math.max(...values);
  if (min === null) min = Math.floor(lo) - 1;
  if (max === null) max = Math.max(Math.ceil(hi), min + 1);

  const x = (i) => pad.l + (i / (n - 1)) * plotW;
  const y = (v) => pad.t + (1 - (v - min) / (max - min)) * plotH;

  // Smooth curve: quadratic segments through the midpoints between points
  let path = `M ${x(0)} ${y(values[0])}`;
  for (let i = 1; i < n - 1; i++) {
    const mx = (x(i) + x(i + 1)) / 2, my = (y(values[i]) + y(values[i + 1])) / 2;
    path += ` Q ${x(i)} ${y(values[i])} ${mx} ${my}`;
  }
  path += ` L ${x(n - 1)} ${y(values[n - 1])}`;

  // Grid lines and y-axis labels (5 ticks)
  let grid = "";
  for (let t = 0; t <= 4; t++) {
    const v = min + ((max - min) * t) / 4;
    const yy = y(v);
    const label = max - min <= 5 ? v.toFixed(1) : Math.round(v);
    // Colors come from CSS classes so the chart follows the theme
    grid += `<line class="chart-grid" x1="${pad.l}" x2="${W - pad.r}" y1="${yy}" y2="${yy}" />
             <text class="chart-text" x="${pad.l - 8}" y="${yy + 4}" text-anchor="end" font-size="11">${label}</text>`;
  }

  // One day label per 24 hourly points
  let days = "";
  for (let i = 0; i < n; i += 24) {
    days += `<text class="chart-text" x="${x(i + 12)}" y="${H - 6}" text-anchor="middle" font-size="11">${weekday(times[i])}</text>`;
  }

  wrap.querySelector("svg")?.remove();
  wrap.insertAdjacentHTML(
    "afterbegin",
    `<svg width="${W}" height="${H}">
       ${grid}${days}
       <path class="chart-line" d="${path}" fill="none" stroke-width="2.5" stroke-linecap="round" />
       <g id="hover" visibility="hidden">
         <rect class="chart-bar" id="hover-bar" width="22" y="${pad.t}" height="${plotH}" rx="11" />
         <circle class="chart-dot" id="hover-dot" r="6" stroke-width="3" />
       </g>
     </svg>`
  );

  const avg = values.reduce((a, b) => a + b, 0) / n;
  $("avg-chip").textContent = `Average ${avg.toFixed(max - min <= 5 ? 1 : 0)}${cfg.unit}`;

  // Hover: snap to the nearest data point
  const svg = wrap.querySelector("svg");
  const tip = $("chart-tip");
  svg.addEventListener("mousemove", (e) => {
    const rect = svg.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const i = Math.max(0, Math.min(n - 1, Math.round(((mouseX - pad.l) / plotW) * (n - 1))));
    const px = x(i), py = y(values[i]);

    $("hover").setAttribute("visibility", "visible");
    $("hover-bar").setAttribute("x", px - 11);
    $("hover-dot").setAttribute("cx", px);
    $("hover-dot").setAttribute("cy", py);

    tip.hidden = false;
    tip.style.left = px + "px";
    tip.style.top = py + "px";
    const shown = max - min <= 5 ? values[i].toFixed(1) : Math.round(values[i]);
    tip.textContent = `${weekday(times[i])} ${clock(times[i])} · ${shown}${cfg.unit}`;
  });
  svg.addEventListener("mouseleave", () => {
    $("hover").setAttribute("visibility", "hidden");
    tip.hidden = true;
  });
}

// Renders the whole dashboard from state.data
function render() {
  const d = state.data;
  if (!d) return;
  renderCurrent(d);
  renderLocation(d);
  renderHome(d);
  renderAlerts(d);
  if (state.clockZone !== d.timezone) {   // rebuild the formatter only when the timezone changes
    state.clockZone = d.timezone;
    setupClock(d);
  } else {
    updateClock();
  }
  renderForecast(d);
  renderSun(d);
  renderSaved();   // also syncs the Save button state
  renderHomeCitySetting();
  drawChart();
  window.WeatherBackground?.setWeather(d.current.code, d.current.isDay);
  $("dashboard").hidden = false;
  $("dashboard-empty").hidden = true;
  window.WeatherMap?.update(d);   // after unhiding the dashboard so the mini map can measure its container
}

// ---------- API ----------
// The optional place carries exact coordinates from a suggestion or map pick,
// so that e.g. "London, Canada" is not resolved to "London, UK".
// place.mine marks the visitor's own location.
// Options: note = text above the placeholders; quiet = background refresh with no loading message.
// Only the newest request counts: a slow answer for an earlier city is ignored.
function weatherUrl(city, place) {
  let url = `/api/weather?city=${encodeURIComponent(city)}`;
  if (place) url += `&lat=${place.lat}&lon=${place.lon}&country=${encodeURIComponent(place.country || "")}`;
  return url;
}

// Weather straight from Open-Meteo (each visitor has their own free allowance there);
// if that fails, the same answer via our server. Resolves to { data } or { error: message }.
async function getWeather(city, place) {
  const coords = place && place.lat != null ? place : undefined;
  try {
    return { data: await WeatherCore.fetchWeather(city, coords) };
  } catch (err) {
    if (err.notFound) return { error: err.message };
  }
  try {
    const response = await fetch(weatherUrl(city, coords));
    const data = await response.json();
    return response.ok ? { data } : { error: data.error };
  } catch {
    return { error: navigator.onLine
      ? "Cannot reach the weather service. Try again in a moment."
      : "You are offline, and this city has not been opened on this device before." };
  }
}

let loadSeq = 0;
async function loadCity(city, place, { note, quiet = false } = {}) {
  const myLoad = ++loadSeq;
  const outdated = () => myLoad !== loadSeq;
  state.loading = true;
  // A new city shows placeholders on the home page; refreshing the same city keeps the old numbers
  const d = state.data;
  const switching = !d || !place || place.lat !== d.latitude || place.lon !== d.longitude;
  if (switching) renderHomeSkeleton(note);
  if (!quiet) $("dashboard").classList.add("loading");
  if (quiet || (switching && document.body.dataset.view === "home")) hideMessage();   // placeholders say it already
  else showMessage("Loading...");

  const failed = (text) => {
    if (quiet && state.data) return;   // a failed background refresh keeps the current numbers
    showMessage(text, true);
    if (state.data) {   // put back the city that was on screen
      renderHome(state.data);
      renderAlerts(state.data);
    }
    else showWelcome();
  };

  try {
    const { data, error } = await getWeather(city, place);
    if (outdated()) return;
    if (error) {
      failed(error);
      return;
    }

    hideMessage();
    data.mine = Boolean(place?.mine);
    state.data = data;
    state.hour = 0;
    // Restore this exact place on the next visit
    localStorage.setItem("lastPlace", JSON.stringify({
      city: data.city, lat: data.latitude, lon: data.longitude, country: data.country, mine: data.mine,
    }));
    render();
  } catch (err) {
    console.error(err);
    if (!outdated()) failed("Something went wrong showing this city.");
  } finally {
    if (!outdated()) {
      state.loading = false;
      $("dashboard").classList.remove("loading");
    }
  }
}

// User-initiated city change: show the dashboard, then load
function openCity(city, place) {
  state.userPicked = true;
  go("dashboard");
  loadCity(city, place);
}

// ---------- My location ----------
// Browsers only share location with secure pages (https or localhost), so a phone
// opening http://192.168.x.x falls back to search.
function getPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation || !window.isSecureContext) return reject({ code: "unsupported" });
    navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 10000, maximumAge: 10 * 60 * 1000 });
  });
}

// Coordinates -> { city, lat, lon, country } named after the nearest known city
async function placeFor(position) {
  const lat = Number(position.coords.latitude.toFixed(4));
  const lon = Number(position.coords.longitude.toFixed(4));
  try {
    const res = await fetch(`/api/map/place?lat=${lat}&lon=${lon}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const p = await res.json();
    return { city: p.name, lat, lon, country: p.country, mine: true };
  } catch {
    // The weather still works without a place name
    return { city: `${lat.toFixed(2)}°, ${lon.toFixed(2)}°`, lat, lon, country: "", mine: true };
  }
}

const LOCATION_ERRORS = {
  1: "Location access is blocked. Allow it in your browser's site settings, then try again.",
  2: "Your location is not available right now. Search for your city instead.",
  3: "Finding your location took too long. Try again.",
  unsupported: "Location only works on a secure page (https or localhost). Search for your city instead.",
};

async function useMyLocation() {
  const btn = $("locate-btn");
  btn.classList.add("busy");
  btn.disabled = true;
  try {
    const place = await placeFor(await getPosition());
    state.userPicked = true;
    go("home");
    await loadCity(place.city, place, { note: "Your location" });
  } catch (err) {
    showMessage(LOCATION_ERRORS[err?.code] || "Could not find your location.", true);
  } finally {
    btn.classList.remove("busy");
    btn.disabled = false;
  }
}
$("locate-btn").addEventListener("click", useMyLocation);

// First visit: Home shows the welcome screen while the browser asks for the visitor's location.
// If location is allowed, that city opens (unless the visitor has already chosen one);
// if it is blocked or ignored, the welcome screen simply stays.
function firstVisit() {
  showWelcome();
  getPosition()
    .then(placeFor)
    .then((place) => {
      if (!state.userPicked) loadCity(place.city, place, { note: "Your location" });
    })
    .catch(() => {});
}

// ---------- Search autocomplete ----------
// HTML-escapes external text such as city names
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// City suggestions under a text box. Used by the top search box and the
// two boxes on the Compare page. onPick receives the chosen suggestion.
// Returns { cancel } to drop pending suggestions, e.g. when the form is submitted.
function attachSuggest({ input, list, container, onPick }) {
  let items = [];
  let active = -1;    // keyboard-highlighted item, -1 = none
  let latest = 0;     // sequence number used to discard stale responses
  let timer;

  function close() {
    list.hidden = true;
    active = -1;
    input.setAttribute("aria-expanded", "false");
  }

  function show(query) {
    if (items.length === 0) {
      list.innerHTML = `<li class="empty">No cities found</li>`;
    } else {
      const n = query.length;
      list.innerHTML = items
        .map((s, i) => {
          // Bold the typed prefix
          const match = s.name.toLowerCase().startsWith(query.toLowerCase());
          const title = match ? `<b>${esc(s.name.slice(0, n))}</b>${esc(s.name.slice(n))}` : esc(s.name);
          const sub = [s.region, s.country].filter(Boolean).join(", ");
          return `<li role="option" data-index="${i}" class="${i === active ? "active" : ""}">
                    <span>${title}</span><small>${esc(sub)}</small>
                  </li>`;
        })
        .join("");
    }
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
  }

  async function load() {
    const q = input.value.trim();
    if (!q) {
      items = [];
      close();
      return;
    }
    const mine = ++latest;
    try {
      // Open-Meteo place search finds small towns (3+ letters); our server's list covers 1-2 letters
      const [remote, local] = await Promise.all([
        q.length >= 3 ? WeatherCore.searchPlaces(q, 8).catch(() => []) : [],
        fetch(`/api/suggest?q=${encodeURIComponent(q)}`).then((r) => r.json()).catch(() => []),
      ]);
      if (mine !== latest) return;   // a newer request has been issued since
      const seen = new Set();
      items = [...remote, ...local].filter((s) => {
        const key = `${s.name.toLowerCase()}|${s.country}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      }).slice(0, 8);
      active = -1;
      show(q);
    } catch {
      close();
    }
  }

  function pick(s) {
    clearTimeout(timer);
    latest++;   // a search still on its way must not reopen the list
    input.value = s.name;
    items = [];
    close();
    onPick(s);
  }

  // Debounce: query 150 ms after the last keystroke
  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(load, 150);
  });
  input.addEventListener("focus", () => {
    if (input.value.trim() && items.length) show(input.value.trim());
  });
  input.addEventListener("keydown", (e) => {
    if (list.hidden || items.length === 0) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      active = (active + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
      show(input.value.trim());
      list.querySelector(".active")?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter" && active >= 0) {
      e.preventDefault();
      pick(items[active]);
    } else if (e.key === "Escape") {
      close();
    }
  });
  // mousedown fires before the input blurs, so the selection is not lost
  list.addEventListener("mousedown", (e) => {
    const li = e.target.closest("li[data-index]");
    if (!li) return;
    e.preventDefault();
    pick(items[Number(li.dataset.index)]);
  });
  document.addEventListener("click", (e) => {
    if (!container.contains(e.target)) close();
  });

  return {
    cancel() {
      clearTimeout(timer);
      latest++;   // invalidate in-flight requests
      close();
    },
  };
}

const placeOf = (s) => ({ lat: s.latitude, lon: s.longitude, country: s.country });

const input = $("city-input");
const mainSuggest = attachSuggest({
  input,
  list: $("suggestions"),
  container: $("search-form"),
  onPick: (s) => openCity(s.name, placeOf(s)),
});

// ---------- Welcome screen ----------
// A city chosen here opens on Home, where the visitor already is.
function openFromWelcome(city, place) {
  state.userPicked = true;
  $("welcome-input").blur();
  loadCity(city, place);
}
const welcomeSuggest = attachSuggest({
  input: $("welcome-input"),
  list: $("welcome-list"),
  container: $("welcome-form"),
  onPick: (s) => openFromWelcome(s.name, placeOf(s)),
});
$("welcome-form").addEventListener("submit", (e) => {
  e.preventDefault();
  welcomeSuggest.cancel();
  const city = $("welcome-input").value.trim();
  if (city) openFromWelcome(city);
});
$("welcome-locate").addEventListener("click", useMyLocation);
$("welcome-popular").innerHTML = $("popular").innerHTML;
$("welcome-popular").addEventListener("click", (e) => {
  const chip = e.target.closest("[data-popular]");
  if (!chip) return;
  const [name, country, lat, lon] = POPULAR[Number(chip.dataset.popular)];
  openFromWelcome(name, { lat, lon, country });
});

// ---------- Voice search ----------
// Uses the browser's speech recognition (Chrome, Edge, Safari). Hidden where it is missing,
// and on insecure pages, where browsers refuse the microphone.
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;

// "What's the weather like in New York today?" -> "New York"
function cityFromSpeech(text) {
  let t = text.trim().replace(/[.?!]+$/, "");
  const after = t.match(/\b(?:in|for|at)\s+(.+)$/i);   // the words after the last "in/for/at"
  if (after) t = after[1];
  let previous;
  do {
    previous = t;
    t = t.replace(/^(?:weather|forecast|temperature|show|search|find)\s+/i, "")
         .replace(/\s+(?:weather|forecast|temperature|today|tomorrow|now|right now|please)$/i, "")
         .trim();
  } while (t !== previous);
  return t.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

if (Recognition && window.isSecureContext) {
  const mic = $("mic-btn");
  mic.hidden = false;
  let recognition = null;

  const stop = () => {
    mic.classList.remove("listening");
    mic.setAttribute("aria-label", "Search by voice");
    input.placeholder = "Search city";
    recognition = null;
  };

  const VOICE_ERRORS = {
    "not-allowed": "Microphone access is blocked. Allow it in your browser's site settings.",
    "no-speech": "I didn't hear anything. Press the microphone and say a city name.",
    "audio-capture": "No microphone was found.",
    network: "Voice search needs an internet connection.",
  };

  mic.addEventListener("click", () => {
    if (recognition) { recognition.stop(); return; }   // second press stops listening
    recognition = new Recognition();
    recognition.lang = navigator.language || "en-US";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (e) => {
      const city = cityFromSpeech(e.results[0][0].transcript);
      if (!city) return;
      input.value = city;
      mainSuggest.cancel();
      openCity(city);
    };
    recognition.onerror = (e) => {
      if (e.error !== "aborted") showMessage(VOICE_ERRORS[e.error] || "Voice search did not work. Try typing instead.", true);
    };
    recognition.onend = stop;
    mic.classList.add("listening");
    mic.setAttribute("aria-label", "Stop listening");
    input.value = "";
    input.placeholder = "Listening… say a city";
    recognition.start();
  });
}

// ---------- Share a city ----------
// Links look like  #/city?name=London&country=United+Kingdom&lat=51.5072&lon=-0.1276
function shareLink(d) {
  const params = new URLSearchParams({ name: d.city, country: d.country || "", lat: d.latitude, lon: d.longitude });
  return `${location.origin}${location.pathname}#/city?${params}`;
}

// Shows a short note in the message bar, then hides it
let flashSeq = 0;
function flash(text) {
  showMessage(text);
  const mine = ++flashSeq;
  setTimeout(() => { if (mine === flashSeq && $("message").textContent === text) hideMessage(); }, 3500);
}

// Phones get the system share sheet; computers copy the link
async function shareCity() {
  const d = state.data;
  if (!d) return;
  const url = shareLink(d);
  if (navigator.share && matchMedia("(pointer: coarse)").matches) {
    try {
      await navigator.share({ title: `Weather in ${d.city}`, text: `${d.city}: ${deg(d.current.temperature)}, ${d.current.description}`, url });
      return;
    } catch (err) {
      if (err.name === "AbortError") return;   // the visitor closed the share sheet
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    flash(`Link to ${d.city} copied. Paste it anywhere to share.`);
  } catch {
    window.prompt("Copy this link:", url);   // clipboard is unavailable on insecure pages
  }
}
document.querySelectorAll("[data-share]").forEach((btn) => btn.addEventListener("click", shareCity));

// Opens the city from a shared link, then shows it on the Home page
function openSharedLink(hash) {
  const p = new URLSearchParams(hash.split("?")[1] || "");
  history.replaceState(null, "", "#/home");
  route();
  const name = (p.get("name") || "").trim().slice(0, 100);
  if (!name) return false;
  const lat = Number(p.get("lat")), lon = Number(p.get("lon"));
  const hasCoords = p.get("lat") && p.get("lon") && Number.isFinite(lat) && Number.isFinite(lon) &&
    Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
  state.userPicked = true;
  loadCity(name, hasCoords ? { lat, lon, country: p.get("country") || "" } : undefined);
  return true;
}

// ---------- Saved cities (kept in this browser) ----------
// Each visitor has their own list in localStorage; the server only supplies the weather.
const SAVED_KEY = "savedCities";
const MAX_SAVED = 12;
state.saved = [];   // [{ name, country, latitude, longitude, weather }]

const toUnit = (c) => Math.round(state.unit === "C" ? c : (c * 9) / 5 + 32);
const savedKey = (c) => `${c.name}|${c.country}`;

// A city is identified by name, country and position (two towns can share a name and country)
function savedMatch(d) {
  return d && state.saved.find((c) => c.name === d.city && c.country === d.country &&
    Math.abs(c.latitude - d.latitude) < 0.05 && Math.abs(c.longitude - d.longitude) < 0.05);
}

function readSaved() {
  try {
    const list = JSON.parse(localStorage.getItem(SAVED_KEY));
    if (!Array.isArray(list)) return [];
    return list
      .filter((c) => c && typeof c.name === "string" && Number.isFinite(c.latitude) && Number.isFinite(c.longitude))
      .slice(0, MAX_SAVED);
  } catch {
    return [];
  }
}

// Only the place is stored; weather is fetched fresh on every load
function writeSaved() {
  const places = state.saved.map(({ name, country, latitude, longitude }) => ({ name, country, latitude, longitude }));
  localStorage.setItem(SAVED_KEY, JSON.stringify(places));
}

// Shows the list straight away (with any weather already known), then fills in the current weather
let savedRequest = 0;
async function loadSaved() {
  const known = new Map(state.saved.map((c) => [savedKey(c), c.weather]));
  const list = readSaved().map((c) => ({ ...c, weather: known.get(savedKey(c)) || null }));
  state.saved = list;
  renderSaved();
  if (!list.length) return;

  const myRequest = ++savedRequest;
  try {
    // Straight from Open-Meteo, else via our server
    const weather = await WeatherCore.fetchSummaries(list).catch(async () => {
      const lat = list.map((c) => c.latitude).join(",");
      const lon = list.map((c) => c.longitude).join(",");
      return (await fetch(`/api/cities?lat=${lat}&lon=${lon}`)).json();
    });
    if (myRequest !== savedRequest || !Array.isArray(weather)) return;
    list.forEach((c, i) => { c.weather = weather[i] || c.weather; });
    renderSaved();
  } catch {
    // the cards stay, just without weather
  }
}

// The same short summary as WeatherCore.fetchSummaries, taken from a full weather response
const summaryFrom = (d) => ({
  temperature: d.current.temperature,
  max: d.forecast[0]?.max,
  min: d.forecast[0]?.min,
  code: d.current.code,
  isDay: d.current.isDay,
  description: d.current.description,
  timezone: d.timezone,
});

function renderSaved() {
  const current = savedMatch(state.data);

  $("saved-list").innerHTML = state.saved
    .map((c, i) => {
      const w = c.weather;
      const isCurrent = current === c;
      return `
      <div class="saved-card ${isCurrent ? "is-current" : ""}">
        <button type="button" class="sc-remove" data-remove="${i}" aria-label="Remove ${esc(c.name)}">×</button>
        <button type="button" class="sc-open" data-open="${i}">
          <span class="sc-icon">${w ? iconFor(w.code, w.isDay) : Icons.pin()}</span>
          <span class="sc-name">${esc(c.name)}</span>
          <span class="sc-country">${esc(c.country)}</span>
          <span class="sc-temp">${w ? `${toUnit(w.temperature)}°<small>/${toUnit(w.min)}°</small>` : "–"}</span>
          ${w ? `<span class="sc-time" data-tz="${esc(w.timezone)}"></span>` : ""}
        </button>
      </div>`;
    })
    .join("");

  // The "+" card hint and the Save button reflect the city on screen
  const d = state.data;
  if (d && !current) $("saved-hint").textContent = `Save ${d.city}`;
  else $("saved-hint").textContent = state.saved.length ? "Search a city, then save it" : "Save cities to see them here.";

  const btn = $("save-btn");
  btn.textContent = current ? "★ Saved" : "☆ Save";
  btn.classList.toggle("saved", Boolean(current));
  btn.title = current ? "Remove from saved cities" : "Save this city";

  renderHomeCities();
  tickSavedClocks();
}

// Saves the current city, or removes it if already saved
function toggleSave() {
  const d = state.data;
  if (!d) return;
  const existing = savedMatch(d);
  if (existing) {
    state.saved = state.saved.filter((c) => c !== existing);
  } else if (state.saved.length >= MAX_SAVED) {
    showMessage(`You can save up to ${MAX_SAVED} cities. Remove one first.`, true);
    return;
  } else {
    state.saved = [...state.saved, { name: d.city, country: d.country, latitude: d.latitude, longitude: d.longitude, weather: summaryFrom(d) }];
  }
  writeSaved();
  renderSaved();
}

function removeSaved(index) {
  // A new array, so a weather lookup still running for the old list can't fill the wrong cards
  state.saved = state.saved.filter((_, i) => i !== index);
  writeSaved();
  renderSaved();
}

// Keep other open tabs of the app in step
window.addEventListener("storage", (e) => { if (e.key === SAVED_KEY) loadSaved(); });

// Local time on each saved card; one cached formatter per timezone
const savedClockFormats = {};
function tickSavedClocks() {
  document.querySelectorAll(".sc-time[data-tz]").forEach((el) => {
    const tz = el.dataset.tz;
    try {
      savedClockFormats[tz] ||= new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" });
      el.textContent = savedClockFormats[tz].format(new Date());
    } catch {
      el.textContent = "";
    }
  });
}

$("save-btn").addEventListener("click", toggleSave);

// "+" card: save the current city, or focus the search box if it is already saved
$("saved-add").addEventListener("click", () => {
  if (state.data && !savedMatch(state.data)) toggleSave();
  else input.focus();
});

// "×" removes a city; anywhere else on the card opens it
$("saved-list").addEventListener("click", (e) => {
  const remove = e.target.closest("[data-remove]");
  if (remove) {
    removeSaved(Number(remove.dataset.remove));
    return;
  }
  const open = e.target.closest("[data-open]");
  if (open) {
    const c = state.saved[Number(open.dataset.open)];
    state.userPicked = true;
    loadCity(c.name, { lat: c.latitude, lon: c.longitude, country: c.country });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
});

// ---------- Events ----------
$("search-form").addEventListener("submit", (e) => {
  e.preventDefault();
  mainSuggest.cancel();
  const city = input.value.trim();
  if (city) openCity(city);
});

// Shared handler for segmented toggles: marks the clicked button active, then calls onPick
function setupToggle(id, onPick) {
  $(id).addEventListener("click", (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;
    $(id).querySelectorAll("button").forEach((b) => b.classList.toggle("active", b === btn));
    onPick(btn);
  });
}
setupToggle("metric-toggle", (b) => { state.metric = b.dataset.metric; drawChart(); });
setupToggle("days-toggle", (b) => { state.days = Number(b.dataset.days); renderForecast(state.data); });

// Marks the button whose data-attribute matches value as active, inside each container
function markActive(ids, attr, value) {
  for (const id of ids) {
    $(id).querySelectorAll("button").forEach((b) => b.classList.toggle("active", b.dataset[attr] === value));
  }
}

// ---------- Units (top bar and settings stay in sync) ----------
function setUnit(unit) {
  state.unit = unit;
  localStorage.setItem("unit", unit);
  markActive(["unit-toggle", "set-unit"], "unit", unit);
  render();
  renderSaved();
  renderCompare();
}
for (const id of ["unit-toggle", "set-unit"]) {
  $(id).addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-unit]");
    if (btn) setUnit(btn.dataset.unit);
  });
}
markActive(["unit-toggle", "set-unit"], "unit", state.unit);

// Reloads the city on screen and the saved cities
function refreshAll(quiet = false) {
  const d = state.data;
  if (d) loadCity(d.city, { lat: d.latitude, lon: d.longitude, country: d.country, mine: d.mine }, { quiet });
  loadSaved();
}
$("nav-refresh").addEventListener("click", () => refreshAll());

// ---------- Auto refresh and "Updated ... ago" ----------
const REFRESH_MS = 15 * 60 * 1000;
const ageMs = () => Date.now() - Date.parse(state.data?.updatedAt || 0);

// Every minute, and when the tab comes back into view: refresh if the data is 15+ minutes old.
// Hidden tabs and loads already in progress are left alone.
function refreshIfStale() {
  if (!state.data || state.loading || document.hidden || !navigator.onLine) return;
  if (ageMs() >= REFRESH_MS) refreshAll(true);
}
setInterval(refreshIfStale, 60 * 1000);
document.addEventListener("visibilitychange", refreshIfStale);
window.addEventListener("online", () => { updateFreshness(); refreshIfStale(); });
window.addEventListener("offline", updateFreshness);

function updateFreshness() {
  const el = $("hero-updated");
  const d = state.data;
  if (!d?.updatedAt || $("view-home").hasAttribute("aria-busy")) { el.textContent = ""; return; }
  const mins = Math.floor(ageMs() / 60000);
  const when = mins < 1 ? "just now"
    : mins < 60 ? `${mins} min ago`
    : `at ${new Date(d.updatedAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
  const offline = !navigator.onLine;
  el.classList.toggle("offline", offline);
  el.textContent = offline ? `Offline · showing weather saved ${when}` : `Updated ${when}`;
}

// ---------- Settings ----------
function updateAnimSwitch() {
  const on = Boolean(window.WeatherBackground?.isEnabled());
  $("set-anim").setAttribute("aria-checked", String(on));
}
$("set-anim").addEventListener("click", () => {
  window.WeatherBackground?.setEnabled(!window.WeatherBackground.isEnabled());
  updateAnimSwitch();
});
updateAnimSwitch();

$("set-theme").addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-theme-option]");
  if (btn && btn.dataset.themeOption !== document.documentElement.dataset.theme) {
    applyTheme(btn.dataset.themeOption, true);
  }
});

// Home city: opened on start-up instead of the last viewed city
function readHomeCity() {
  try { return JSON.parse(localStorage.getItem("homeCity")); } catch { return null; }
}
function renderHomeCitySetting() {
  const home = readHomeCity();
  $("home-city-desc").textContent = home
    ? `Opens ${home.city}${home.country ? ", " + home.country : ""} on start-up`
    : "Opens the last city you viewed";
  $("clear-home-city").hidden = !home;
  const d = state.data;
  const isHome = Boolean(d && home && home.lat === d.latitude && home.lon === d.longitude);
  $("set-home-city").textContent = isHome ? "✓ Home city" : d ? `Use ${d.city}` : "Use current city";
  $("set-home-city").disabled = !d || isHome;
}
$("set-home-city").addEventListener("click", () => {
  const d = state.data;
  if (!d) return;
  localStorage.setItem("homeCity", JSON.stringify({ city: d.city, lat: d.latitude, lon: d.longitude, country: d.country }));
  renderHomeCitySetting();
});
$("clear-home-city").addEventListener("click", () => {
  localStorage.removeItem("homeCity");
  renderHomeCitySetting();
});

// ---------- Compare page ----------
// Two cities side by side. The picks last for this visit; the weather comes from getWeather.
const compare = { a: null, b: null, data: { a: null, b: null }, seq: { a: 0, b: 0 } };
const SIDES = ["a", "b"];
const samePlace = (p, q) => p && q && p.lat != null && Math.abs(p.lat - q.lat) < 0.01 && Math.abs(p.lon - q.lon) < 0.01;

// First city: the one on screen. Second: a saved city, else a popular one, that is different.
function compareDefaults() {
  const d = state.data;
  const choices = [
    ...state.saved.map((c) => ({ city: c.name, lat: c.latitude, lon: c.longitude, country: c.country })),
    ...POPULAR.map(([city, country, lat, lon]) => ({ city, lat, lon, country })),
  ];
  compare.a ||= d ? { city: d.city, lat: d.latitude, lon: d.longitude, country: d.country } : choices[0];
  compare.b ||= choices.find((p) => !samePlace(p, compare.a));
}

async function loadCompare(side) {
  const p = compare[side];
  $(`cmp-${side}`).value = p.city;
  compare.data[side] = null;
  renderCompare();
  const mine = ++compare.seq[side];
  const { data, error } = await getWeather(p.city, p);
  const result = error ? { error } : data;
  if (mine !== compare.seq[side]) return;   // a newer pick replaced this one
  compare.data[side] = result;
  if (!result.error) {   // a typed name now has exact coordinates
    compare[side] = { city: result.city, lat: result.latitude, lon: result.longitude, country: result.country };
    $(`cmp-${side}`).value = result.city;
  }
  renderCompare();
}

// Called when the page opens: fill in defaults, load what is missing or older than 15 minutes
function showCompare() {
  compareDefaults();
  for (const side of SIDES) {
    const d = compare.data[side];
    $(`cmp-${side}`).value = compare[side].city;
    if (!d || d.error || Date.now() - Date.parse(d.updatedAt) > REFRESH_MS) loadCompare(side);
  }
  renderCompare();
}

for (const side of SIDES) {
  const box = $(`cmp-${side}`);
  const suggest = attachSuggest({
    input: box,
    list: $(`cmp-${side}-list`),
    container: box.parentElement,
    onPick: (s) => { compare[side] = { city: s.name, ...placeOf(s) }; loadCompare(side); },
  });
  // Enter without choosing a suggestion: look the name up
  box.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.defaultPrevented || !box.value.trim()) return;
    suggest.cancel();
    compare[side] = { city: box.value.trim() };
    loadCompare(side);
  });
}

$("cmp-swap").addEventListener("click", () => {
  [compare.a, compare.b] = [compare.b, compare.a];
  [compare.data.a, compare.data.b] = [compare.data.b, compare.data.a];
  compare.seq.a++; compare.seq.b++;   // answers still on their way are for the old sides
  for (const side of SIDES) {
    $(`cmp-${side}`).value = compare[side]?.city || "";
    if (!compare.data[side]) loadCompare(side);
  }
  renderCompare();
});

const localTime = (tz) => new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(new Date());

// Minutes ahead of UTC for a timezone, e.g. "Asia/Kolkata" -> 330
function tzOffsetMinutes(tz) {
  const name = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "longOffset" })
    .formatToParts(new Date()).find((p) => p.type === "timeZoneName")?.value || "";
  const m = /GMT([+-])(\d{1,2})(?::(\d{2}))?/.exec(name);
  return m ? (m[1] === "-" ? -1 : 1) * (parseInt(m[2], 10) * 60 + parseInt(m[3] || "0", 10)) : 0;
}
const duration = (mins) => `${Math.floor(Math.abs(mins) / 60)}h${Math.abs(mins) % 60 ? ` ${Math.abs(mins) % 60}m` : ""}`;

function cmpCard(side, d, p) {
  const shell = (body) => `<div class="card cmp-card ${side}">${body}</div>`;
  if (!d) return shell(`<div class="cmp-loading">Loading ${esc(p?.city || "")}…</div>`);
  if (d.error) return shell(`<div class="cmp-loading">${esc(d.error)}</div>`);
  const today = d.forecast[0];
  return shell(`
    <div class="cmp-head">
      <span class="cmp-icon">${iconFor(d.current.code, d.current.isDay)}</span>
      <div><strong>${esc(d.city)}</strong><small>${esc(d.country || "")} · ${localTime(d.timezone)}</small></div>
    </div>
    <div class="cmp-temp">${deg(d.current.temperature)}</div>
    <div class="cmp-desc">${esc(d.current.description)} · H:${deg(today.max)} L:${deg(today.min)}</div>`);
}

// A few plain sentences about the biggest differences
function compareSummary(A, B) {
  const out = [];
  const n = (d) => `<strong>${esc(d.city)}</strong>`;

  const gapC = A.current.temperature - B.current.temperature;
  const gap = Math.round(state.unit === "C" ? gapC : (gapC * 9) / 5);
  if (Math.abs(gap) < 1) out.push(`${n(A)} and ${n(B)} are about the same temperature right now.`);
  else out.push(`${n(gap > 0 ? A : B)} is ${Math.abs(gap)}° warmer than ${n(gap > 0 ? B : A)} right now.`);

  const wet = (d) => (d.rainNext24h ?? 0) >= 0.5;
  const mm = (d) => `${(d.rainNext24h ?? 0).toFixed(1)} mm`;
  if (!wet(A) && !wet(B)) out.push("Both should stay dry for the next 24 hours.");
  else if (wet(A) && wet(B)) out.push(`Rain is expected in both over the next 24 hours: ${mm(A)} in ${n(A)}, ${mm(B)} in ${n(B)}.`);
  else {
    const [rainy, dry] = wet(A) ? [A, B] : [B, A];
    out.push(`${n(rainy)} expects ${mm(rainy)} of rain in the next 24 hours; ${n(dry)} should stay dry.`);
  }

  if (A.air && B.air && Math.abs(A.air.aqi - B.air.aqi) >= 20) {
    const [clean, dirty] = A.air.aqi < B.air.aqi ? [A, B] : [B, A];
    out.push(`The air is cleaner in ${n(clean)} (AQI ${clean.air.aqi} vs ${dirty.air.aqi}).`);
  }

  const time = tzOffsetMinutes(A.timezone) - tzOffsetMinutes(B.timezone);
  out.push(time === 0 ? `${n(A)} and ${n(B)} share the same time.`
    : `${n(A)} is ${duration(time)} ${time > 0 ? "ahead of" : "behind"} ${n(B)}.`);
  return out;
}

const COMPARE_ROWS = [
  ["Now", (d) => `${deg(d.current.temperature)}, ${esc(d.current.description).toLowerCase()}`],
  ["Feels like", (d) => deg(d.current.feelsLike)],
  ["Today", (d) => `H:${deg(d.forecast[0].max)} L:${deg(d.forecast[0].min)}`],
  ["Humidity", (d) => `${d.current.humidity}%`],
  ["Wind", (d) => { const w = wind(d.current.windSpeed); return `${w.value} ${w.unit} from the ${compassFor(d.current.windDirection ?? 0)}`; }],
  ["Chance of rain", (d) => `${Math.max(...d.hourly.map((h) => h.rainChance ?? 0))}% in the next 12 h`],
  ["Rain, next 24 h", (d) => `${(d.rainNext24h ?? 0).toFixed(1)} mm`],
  ["UV index", (d) => `${Math.round(d.current.uv)} now, ${Math.round(Math.max(...d.chart.uv.slice(0, 24)))} at peak`],
  ["Air quality", (d) => (d.air ? `${d.air.aqi}, ${levelFor(AQI_LEVELS, d.air.aqi).toLowerCase()}` : "–")],
  ["Sunrise / sunset", (d) => `${clock(d.sun.sunrise, true).toUpperCase()} / ${clock(d.sun.sunset, true).toUpperCase()}`],
  ["Daylight", (d) => duration(daylightMinutes(d))],
  ["Local time", (d) => localTime(d.timezone)],
];

function renderCompare() {
  if (!compare.a) return;
  const A = compare.data.a, B = compare.data.b;
  $("compare-cards").innerHTML = SIDES.map((s) => cmpCard(s, compare.data[s], compare[s])).join("");

  const ready = Boolean(A && B && !A.error && !B.error);
  document.querySelectorAll("#view-compare .compare-block").forEach((el) => { el.hidden = !ready; });
  $("compare-summary").innerHTML = ready ? compareSummary(A, B).map((t) => `<li>${t}</li>`).join("") : "";
  if (!ready) return;

  $("compare-table").innerHTML = `
    <thead><tr><th></th>
      <th><i class="cmp-dot cmp-a"></i>${esc(A.city)}</th>
      <th><i class="cmp-dot cmp-b"></i>${esc(B.city)}</th></tr></thead>
    <tbody>${COMPARE_ROWS.map(([label, value]) => `<tr><th scope="row">${label}</th><td>${value(A)}</td><td>${value(B)}</td></tr>`).join("")}</tbody>`;
  $("compare-legend").innerHTML = `
    <span><i class="cmp-dot cmp-a"></i>${esc(A.city)}</span>
    <span><i class="cmp-dot cmp-b"></i>${esc(B.city)}</span>
    <span>solid = high, dashed = low</span>`;
  drawCompareChart(A, B);
}

// Daily highs (solid) and lows (dashed) for the next 7 days, both cities on one scale
function drawCompareChart(A, B) {
  const wrap = $("compare-chart");
  const W = wrap.clientWidth || 600, H = wrap.clientHeight || 240;
  const pad = { l: 40, r: 14, t: 14, b: 26 };
  const days = Math.min(7, A.forecast.length, B.forecast.length);
  const series = [
    { cls: "a", values: A.forecast.slice(0, days).map((f) => toUnit(f.max)) },
    { cls: "a", values: A.forecast.slice(0, days).map((f) => toUnit(f.min)), dashed: true },
    { cls: "b", values: B.forecast.slice(0, days).map((f) => toUnit(f.max)) },
    { cls: "b", values: B.forecast.slice(0, days).map((f) => toUnit(f.min)), dashed: true },
  ];
  // Whole-degree scale with 4 equal steps, so the side labels go up evenly
  const all = series.flatMap((s) => s.values);
  const min = Math.floor(Math.min(...all)) - 1;
  const step = Math.max(1, Math.ceil((Math.max(...all) + 1 - min) / 4));
  const max = min + step * 4;
  const x = (i) => pad.l + (i / (days - 1)) * (W - pad.l - pad.r);
  const y = (v) => pad.t + (1 - (v - min) / (max - min)) * (H - pad.t - pad.b);

  let grid = "";
  for (let t = 0; t <= 4; t++) {
    const v = min + ((max - min) * t) / 4;
    grid += `<line class="chart-grid" x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}"/>
             <text class="chart-text" x="${pad.l - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11">${Math.round(v)}°</text>`;
  }
  const labels = A.forecast.slice(0, days).map((f, i) =>
    `<text class="chart-text" x="${x(i)}" y="${H - 6}" text-anchor="middle" font-size="11">${i === 0 ? "Today" : weekday(f.date)}</text>`).join("");
  const lines = series.map((s) => {
    const points = s.values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
    const dots = s.dashed ? "" : s.values.map((v, i) => `<circle class="cmp-point ${s.cls}" cx="${x(i)}" cy="${y(v)}" r="3.5"/>`).join("");
    return `<polyline class="cmp-line ${s.cls}" points="${points}" ${s.dashed ? 'stroke-dasharray="5 5" opacity="0.7"' : ""}/>${dots}`;
  }).join("");

  wrap.innerHTML = `<svg width="${W}" height="${H}" role="img" aria-label="Daily high and low temperatures for the next ${days} days">${grid}${labels}${lines}</svg>`;
}
new ResizeObserver(() => {
  if (!$("view-compare").hidden && compare.data.a && compare.data.b && !compare.data.a.error && !compare.data.b.error) {
    drawCompareChart(compare.data.a, compare.data.b);
  }
}).observe($("compare-chart"));

// ---------- Sidebar menu ----------
// Hover and keyboard focus are handled in CSS; the button adds a tap/click toggle for touch screens.
const sidebar = $("sidebar");
function setMenuOpen(open) {
  sidebar.classList.toggle("open", open);
  $("menu-btn").setAttribute("aria-expanded", String(open));
}
$("menu-btn").addEventListener("click", () => setMenuOpen(!sidebar.classList.contains("open")));
sidebar.addEventListener("mouseleave", () => setMenuOpen(false));
$("sidebar-menu").addEventListener("click", (e) => { if (e.target.closest(".nav-btn")) setMenuOpen(false); });
document.addEventListener("click", (e) => { if (!sidebar.contains(e.target)) setMenuOpen(false); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") setMenuOpen(false); });

// ---------- Router ----------
const VIEWS = ["home", "dashboard", "map", "compare", "settings"];
const go = (view) => { location.hash = `#/${view}`; };

function route() {
  const name = location.hash.replace(/^#\/?/, "");
  if (name.startsWith("city?")) {   // a shared link: open that city on the Home page
    state.openedLink = openSharedLink(name);
    return;
  }
  const view = VIEWS.includes(name) ? name : "home";
  for (const v of VIEWS) $(`view-${v}`).hidden = v !== view;
  document.querySelectorAll(".nav-btn[data-view]").forEach((a) => {
    const active = a.dataset.view === view;
    a.classList.toggle("active", active);
    if (active) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  document.body.dataset.view = view;
  if (view === "map") window.WeatherMap?.show();
  if (view === "settings") renderHomeCitySetting();
  if (view === "compare") showCompare();
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);

document.querySelectorAll("[data-icon]").forEach((el) => { el.innerHTML = Icons.ui(el.dataset.icon); });

// Redraw the chart when its container resizes (window, layout, forecast toggle)
let chartSize = "";
new ResizeObserver(([entry]) => {
  const { width, height } = entry.contentRect;
  const size = `${Math.round(width)}x${Math.round(height)}`;
  if (size !== chartSize) {   // skip redundant redraws
    chartSize = size;
    drawChart();
  }
}).observe($("chart-wrap"));

// ---------- Startup ----------
setInterval(() => {
  updateClock();
  tickSavedClocks();
  updateFreshness();
}, 1000);
loadSaved();

// Installable app + offline copies (sw.js). Browsers only allow this on https or localhost.
if ("serviceWorker" in navigator && window.isSecureContext) {
  navigator.serviceWorker.register("/sw.js").catch(() => { /* the app still works without it */ });
}

// ---------- Theme ----------
// Colors live in style.css; this sets <html data-theme>, persists the choice
// and notifies the background and maps.
function applyTheme(theme, animate) {
  const root = document.documentElement;
  if (animate) {
    root.classList.add("theme-switching");           // cross-fade colors instead of switching abruptly
    setTimeout(() => root.classList.remove("theme-switching"), 450);
    $("theme-toggle").classList.toggle("spin");
  }
  root.dataset.theme = theme;
  localStorage.setItem("theme", theme);

  const isLight = theme === "light";
  $("theme-toggle").querySelector(".icon").innerHTML = isLight ? Icons.moon() : Icons.sun();
  $("theme-toggle").setAttribute("aria-label", isLight ? "Switch to dark theme" : "Switch to light theme");
  $("theme-toggle").title = isLight ? "Dark theme" : "Light theme";
  markActive(["set-theme"], "themeOption", theme);

  window.WeatherBackground?.setTheme(theme);
  window.WeatherMap?.setTheme(theme);
}

$("theme-toggle").addEventListener("click", () => {
  applyTheme(document.documentElement.dataset.theme === "light" ? "dark" : "light", true);
});
applyTheme(document.documentElement.dataset.theme || "dark", false);

window.WeatherMap?.onPick((name, place) => openCity(name, place));

// Seasonal greeting from WeatherBackground, falling back to "Hello!"
$("greeting").textContent = window.WeatherBackground?.getSeason()?.greeting || "Hello!";

$("today").textContent = new Date().toLocaleDateString("en-GB", {
  weekday: "short", day: "numeric", month: "long", year: "numeric",
});
route();

// Start with the home city, else the last viewed place, else the welcome screen
let startPlace = readHomeCity();
try { startPlace ||= JSON.parse(localStorage.getItem("lastPlace")); } catch { startPlace = null; }
if (!state.openedLink) {   // a shared link loads its own city
  if (startPlace && startPlace.city) loadCity(startPlace.city, startPlace);
  else firstVisit();
}
