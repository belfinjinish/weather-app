// "Ask about the weather": a small chat window next to the Home hero.
// Questions are answered instantly from the forecast already on screen (state.data), so it
// works offline and costs nothing. Typed questions are matched on keywords.
// Uses helpers from app.js: state, $, clock, deg, wind, compassFor, levelFor, AQI_LEVELS, UV_LEVELS,
// alertWhen, wearFor, buildHealth, isDaytime, daylightMinutes, cityNowIso, isoMs.

(() => {
  // ---------- Helpers ----------
  const pct = (v) => `${Math.round(v ?? 0)}%`;
  const mm = (v) => `${(v ?? 0).toFixed(1)} mm`;
  const range = (f) => `${deg(f.min)} to ${deg(f.max)}`;
  const time = (iso) => clock(iso, true).toUpperCase();   // "6:04 PM"
  const hour = (iso) => clock(iso).toUpperCase();         // "1 PM", for hourly forecasts

  // "today", "tomorrow" or "Saturday 26 Dec"
  function dayName(d, i) {
    if (i === 0) return "today";
    if (i === 1) return "tomorrow";
    return new Date(`${d.forecast[i].date}T00:00:00`)
      .toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short" });
  }

  // Rain for a forecast day; older saved answers have no daily totals, so add up the hours
  function dayRain(d, i) {
    const f = d.forecast[i];
    let total = f.rain;
    if (total == null) {
      total = d.chart.time.reduce((sum, t, k) => (t.startsWith(f.date) ? sum + (d.chart.rain[k] || 0) : sum), 0);
    }
    return { mm: total, chance: f.rainChance };
  }

  const STORMY = (code) => code >= 95;
  const RAINY = (code) => (code >= 61 && code <= 67) || (code >= 80 && code <= 82) || code >= 95;   // drizzle is fine
  const SNOWY = (code) => (code >= 71 && code <= 77) || code === 85 || code === 86;

  // ---------- Answers ----------
  const ANSWERS = {
    rainToday(d) {
      const next = d.hourly;
      const wet = next.findIndex((h) => h.rainChance >= 50 || h.rain >= 0.5);
      if (wet === 0) return `Yes, rain is likely right now (${pct(next[0].rainChance)} chance). Take an umbrella.`;
      if (wet > 0) {
        const h = next[wet];
        return `Yes, rain is likely around ${hour(h.time)} (${pct(h.rainChance)} chance). Take an umbrella.`;
      }
      const top = next.reduce((a, b) => ((b.rainChance ?? 0) > (a.rainChance ?? 0) ? b : a));
      if ((top.rainChance ?? 0) >= 30) {
        return `Probably not, but there is a ${pct(top.rainChance)} chance around ${hour(top.time)}. A small umbrella won't hurt.`;
      }
      return `No, it should stay dry for the next 12 hours (at most ${pct(top.rainChance)} chance).`;
    },

    rainTomorrow(d) {
      const f = d.forecast[1];
      if (!f) return "I don't have tomorrow's forecast yet.";
      const { mm: total, chance } = dayRain(d, 1);
      const chanceText = chance != null ? `${pct(chance)} chance` : "";
      if ((chance ?? 0) >= 60 || total >= 2) {
        return `Yes. Rain is likely tomorrow (${[chanceText, `about ${mm(total)}`].filter(Boolean).join(", ")}). ${f.description}, ${range(f)}.`;
      }
      if ((chance ?? 0) >= 30 || total >= 0.5) {
        return `Maybe. There is ${chanceText ? `a ${chanceText} of` : "a little"} rain tomorrow (about ${mm(total)}). ${f.description}, ${range(f)}.`;
      }
      return `No, tomorrow looks dry${chanceText ? ` (${chanceText})` : ""}. ${f.description}, ${range(f)}.`;
    },

    // Best of the next 7 days: dry, comfortable (highs near 26 °C), no storms or snow
    trip(d) {
      const days = d.forecast.slice(0, 7).map((f, i) => {
        const rain = dayRain(d, i);
        const score = (rain.chance ?? Math.min(100, rain.mm * 20)) + Math.abs(f.max - 26) * 3 +
          (STORMY(f.code) ? 60 : 0) + (SNOWY(f.code) ? 40 : 0);
        return { f, i, rain, score };
      });
      if (!days.length) return "I don't have the week's forecast yet.";
      const best = days.reduce((a, b) => (b.score < a.score ? b : a));
      const worst = days.reduce((a, b) => (b.score > a.score ? b : a));
      const rainText = (r) => (r.chance != null ? `${pct(r.chance)} chance of rain` : `${mm(r.mm)} of rain`);
      let text = `${dayName(d, best.i).replace(/^./, (c) => c.toUpperCase())} looks best: ` +
        `${best.f.description.toLowerCase()}, ${range(best.f)}, ${rainText(best.rain)}.`;
      if (worst.i !== best.i && worst.score - best.score > 25) {
        text += ` Avoid ${dayName(d, worst.i)} (${worst.f.description.toLowerCase()}, ${rainText(worst.rain)}).`;
      }
      return text;
    },

    // Running: now, and the best hour in the next 12 (dry, feels-like near 16 °C, daylight)
    run(d) {
      const c = d.current, now = d.hourly[0];
      const problems = [];
      if (RAINY(c.code) || SNOWY(c.code)) problems.push(`${c.description.toLowerCase()} at the moment`);
      else if ((now.rainChance ?? 0) >= 50 || (c.rain ?? 0) >= 0.5) problems.push("it is likely to rain");
      if (c.feelsLike >= 32) problems.push(`it is hot (feels like ${deg(c.feelsLike)})`);
      if (c.feelsLike <= -5) problems.push(`it is very cold (feels like ${deg(c.feelsLike)})`);
      if (d.air?.aqi > 100) problems.push(`the air is ${levelFor(AQI_LEVELS, d.air.aqi).toLowerCase()} (AQI ${d.air.aqi})`);
      if (c.uv >= 8) problems.push(`UV is very high (${Math.round(c.uv)})`);
      if (c.windSpeed >= 40) problems.push("it is very windy");

      const score = (h) => Math.abs(h.feelsLike - 16) + (h.isDay ? 0 : 8) + (h.uv >= 8 ? 10 : 0);
      const options = d.hourly.map((h, i) => ({ h, i, score: score(h) })).filter(({ h }) => (h.rainChance ?? 0) < 40);
      const best = options.length ? options.reduce((a, b) => (b.score < a.score ? b : a)) : null;
      const later = best && best.i > 0
        ? `around ${hour(best.h.time)}: feels like ${deg(best.h.feelsLike)}, ${pct(best.h.rainChance)} chance of rain.`
        : null;
      const airNote = d.air?.aqi > 100 ? " The poor air lasts all day, so an indoor workout may be better." : "";

      if (!problems.length) {
        const muchBetter = later && best.score < score(now) - 4;
        return `Yes, now is fine for a run: feels like ${deg(c.feelsLike)}, ${c.description.toLowerCase()}.` +
          (muchBetter ? ` Even better ${later}` : "");
      }
      if (airNote) return `Not ideal right now: ${problems.join(", ")}.${airNote}`;
      return `Not ideal right now: ${problems.join(", ")}.` +
        (later ? ` A better time is ${later}` : " It stays like this for the next 12 hours, so an indoor workout may be better.");
    },

    wear(d) {
      const c = d.current;
      const extras = [];
      if (d.hourly.some((h) => h.rainChance >= 50 || h.rain >= 0.5)) extras.push("take an umbrella");
      if (Math.max(...d.hourly.map((h) => h.uv ?? 0)) >= 6) extras.push("sunglasses and sunscreen");
      if (c.windSpeed >= 30) extras.push("something windproof");
      const coldest = Math.min(...d.hourly.map((h) => h.feelsLike));
      const later = coldest < c.feelsLike - 6 ? ` It gets colder later (down to ${deg(coldest)}), so bring a layer.` : "";
      return `Feels like ${deg(c.feelsLike)}. Wear ${wearFor(c.feelsLike)}.` +
        (extras.length ? ` Also: ${extras.join(", ")}.` : "") + later;
    },

    air(d) {
      if (!d.air) return `Air quality data is not available for ${d.city}.`;
      const item = buildHealth(d).find((t) => t.icon === "air");
      const level = levelFor(AQI_LEVELS, d.air.aqi);
      if (!item) return `Yes. The air is ${level.toLowerCase()} (AQI ${d.air.aqi}), so it is safe for everyone.`;
      return `The air is ${level.toLowerCase()} (AQI ${d.air.aqi}). ${item.text.replace(/^AQI \d+\.\s*/, "")}`;
    },

    sun(d) {
      const daylight = daylightMinutes(d);
      if (daylight <= 0) return `The sun does not rise in ${d.city} today (polar night).`;
      if (daylight >= 24 * 60 - 1) return `The sun does not set in ${d.city} today (midnight sun).`;
      const now = cityNowIso(d.timezone);
      const length = `${Math.floor(daylight / 60)} h ${daylight % 60} min of daylight`;
      const left = (iso) => {
        const mins = Math.round((isoMs(iso) - isoMs(now)) / 60000);
        return mins >= 60 ? `${Math.floor(mins / 60)} h ${mins % 60} min` : `${mins} min`;
      };
      if (now < d.sun.sunrise) return `Sunrise is at ${time(d.sun.sunrise)} (in ${left(d.sun.sunrise)}) and sunset at ${time(d.sun.sunset)}. ${length}.`;
      if (isDaytime(d, now)) return `Sunset is at ${time(d.sun.sunset)} (in ${left(d.sun.sunset)}). Sunrise was at ${time(d.sun.sunrise)}. ${length} today.`;
      return `The sun set at ${time(d.sun.sunset)}. Today had ${length}; it rose at ${time(d.sun.sunrise)}.`;
    },

    temperature(d) {
      const c = d.current, today = d.forecast[0], tomorrow = d.forecast[1];
      return `It is ${deg(c.temperature)} now and feels like ${deg(c.feelsLike)}.` +
        (today ? ` Today: ${range(today)}.` : "") + (tomorrow ? ` Tomorrow: ${range(tomorrow)}.` : "");
    },

    wind(d) {
      const c = d.current, w = wind(c.windSpeed);
      const feel = c.windSpeed >= 40 ? "Very windy. Secure loose things outside." : c.windSpeed >= 20 ? "A breezy day." : "Fairly calm.";
      const gusts = d.alerts?.find((a) => a.type === "wind");
      return `Wind is ${w.value} ${w.unit} from the ${compassFor(c.windDirection ?? 0)}. ${feel}` +
        (gusts ? ` A wind warning is active ${alertWhen(gusts.from, d).toLowerCase()}.` : "");
    },

    uv(d) {
      const peak = Math.max(...d.chart.uv.slice(0, 24));
      const now = Math.round(d.current.uv);
      const advice = peak >= 6 ? "Use sunscreen and a hat, and stay in the shade around midday." : peak >= 3 ? "Sunscreen is a good idea if you are out for long." : "No sun protection needed.";
      return `UV is ${now} now (${levelFor(UV_LEVELS, now).toLowerCase()}), peaking at ${Math.round(peak)} today. ${advice}`;
    },

    tomorrow(d) {
      const f = d.forecast[1];
      if (!f) return "I don't have tomorrow's forecast yet.";
      const r = dayRain(d, 1);
      return `Tomorrow: ${f.description.toLowerCase()}, ${range(f)}` +
        (r.chance != null ? `, ${pct(r.chance)} chance of rain.` : ".");
    },

    hello(d) {
      return `Hi! Right now ${d.city} is ${deg(d.current.temperature)} and ${d.current.description.toLowerCase()}. What would you like to know?`;
    },
  };

  // Buttons shown under the chat
  const QUICK = [
    ["rainToday", "Will it rain today?"],
    ["rainTomorrow", "Will it rain tomorrow?"],
    ["trip", "Best day for a trip this week?"],
    ["run", "Is it a good time for a run?"],
    ["wear", "What should I wear?"],
    ["air", "Is the air safe?"],
    ["sun", "When is sunset?"],
  ];

  // Typed questions: the first rule whose words appear wins (so "rain tomorrow" beats "rain")
  const RULES = [
    ["rainTomorrow", /\b(tomorrow|tmrw|tmr)\b.*\b(rain|umbrella|wet|shower|drizzle)|\b(rain|umbrella|wet|shower|drizzle).*\b(tomorrow|tmrw|tmr)\b/],
    ["trip", /\b(trip|travel|weekend|picnic|outing|holiday|vacation|beach|best day|which day|week)\b/],
    ["run", /\b(run|running|jog|jogging|exercise|workout|walk|cycle|cycling|bike|sport|play|outside|outdoor)/],
    ["wear", /\b(wear|clothes|clothing|jacket|coat|dress|sweater|outfit)\b/],
    ["air", /\b(air|aqi|pollution|polluted|smog|mask|asthma|breathe|breathing|pm2)/],
    ["rainToday", /\b(rain|raining|umbrella|wet|shower|drizzle|storm|thunder)/],
    ["sun", /\b(sunset|sunrise|dark|daylight|sun rise|sun set|evening|dawn|dusk)\b/],
    ["uv", /\b(uv|sunscreen|sunburn|tan)\b/],
    ["wind", /\b(wind|windy|breeze|gust)/],
    ["temperature", /\b(hot|cold|warm|cool|temperature|temp|degrees|heat|freezing|chilly)\b/],
    ["tomorrow", /\b(tomorrow|tmrw|tmr)\b/],
    ["hello", /^(hi|hii+|hello|hey|hai|vanakkam|good (morning|afternoon|evening))\b/],
  ];

  const FALLBACK = "Sorry, I can only answer simple weather questions about rain, trips, running, clothes, air, sun, wind and temperature. Try one of the buttons below.";

  function answer(question) {
    const d = state.data;
    if (!d) return "Choose a city first, then ask me about its weather.";
    const q = question.toLowerCase();
    const rule = RULES.find(([, re]) => re.test(q));
    return rule ? ANSWERS[rule[0]](d) : FALLBACK;
  }

  // ---------- Chat window ----------
  const panel = $("ask-panel"), log = $("ask-log"), input = $("ask-input"), openBtn = $("ask-btn");
  let chatPlace = null;   // the city the conversation is about

  $("ask-chips").innerHTML = QUICK
    .map(([key, label]) => `<button type="button" class="ask-chip" data-ask="${key}">${label}</button>`)
    .join("");

  function say(text, from) {
    const bubble = document.createElement("div");
    bubble.className = `ask-msg ${from}`;
    bubble.textContent = text;
    log.append(bubble);
    log.scrollTop = log.scrollHeight;
  }

  function ask(question, key) {
    say(question, "user");
    const d = state.data;
    say(key && d ? ANSWERS[key](d) : answer(question), "bot");
  }

  function open() {
    const d = state.data;
    const place = d ? `${d.latitude},${d.longitude}` : null;
    if (place !== chatPlace) {   // a new city starts a new conversation
      chatPlace = place;
      log.innerHTML = "";
      say(d ? `Hi! Ask me anything about the weather in ${d.city}. Tap a question or type your own.`
            : "Choose a city first, then ask me about its weather.", "bot");
    }
    $("ask-title").textContent = d ? `Ask about ${d.city}` : "Ask about the weather";
    panel.hidden = false;
    openBtn.setAttribute("aria-expanded", "true");
    if (matchMedia("(pointer: fine)").matches) input.focus();   // no pop-up keyboard on phones
  }

  function close() {
    panel.hidden = true;
    openBtn.setAttribute("aria-expanded", "false");
  }

  openBtn.addEventListener("click", () => (panel.hidden ? open() : close()));
  $("ask-close").addEventListener("click", () => { close(); openBtn.focus(); });
  $("ask-chips").addEventListener("click", (e) => {
    const chip = e.target.closest("[data-ask]");
    if (chip) ask(chip.textContent, chip.dataset.ask);
  });
  $("ask-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const q = input.value.trim();
    if (!q) return;
    input.value = "";
    ask(q);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !panel.hidden) { close(); openBtn.focus(); }
  });
  document.addEventListener("click", (e) => {
    if (!panel.hidden && !panel.contains(e.target) && !openBtn.contains(e.target)) close();
  });
  window.addEventListener("hashchange", close);   // leaving the page closes the chat

  window.WeatherAsk = { answer, open, close };   // used by the tests
})();
