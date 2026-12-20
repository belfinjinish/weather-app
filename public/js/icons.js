// Inline SVG line icons for weather conditions.
// Strokes use currentColor so icons follow the theme; sun, rain, snow and bolt
// get accent colours via their wi-* classes in CSS.
//
// API: Icons.weather(code, isDay), Icons.sun(), Icons.moon(), Icons.pin(), Icons.ui(name) -> SVG markup string

window.Icons = (() => {
  // Paths are on a 24x24 viewBox.
  const CLOUD = "M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z";
  const MOON = "M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z";

  let uid = 0;   // mask ids must be unique across the document

  const svg = (inner, label) =>
    `<svg class="wi" viewBox="0 0 24 24" role="img" aria-label="${label}" fill="none" stroke="currentColor"
      stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;

  function sunShape(cx, cy, r) {
    let rays = "";
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4, c = Math.cos(a), s = Math.sin(a);
      rays += `<line x1="${(cx + c * r * 1.55).toFixed(2)}" y1="${(cy + s * r * 1.55).toFixed(2)}"
                     x2="${(cx + c * r * 2.05).toFixed(2)}" y2="${(cy + s * r * 2.05).toFixed(2)}"/>`;
    }
    return `<g class="wi-sun"><circle cx="${cx}" cy="${cy}" r="${r}"/>${rays}</g>`;
  }
  const moonShape = (transform = "") => `<path class="wi-moon" d="${MOON}" transform="${transform}"/>`;

  // Draws `back` behind a cloud. The mask cuts a slightly enlarged cloud shape out of
  // `back` so its strokes stop at the cloud outline instead of showing through.
  function behindCloud(back, cloudTransform) {
    const id = `wi-m${++uid}`;
    return `<mask id="${id}"><rect width="24" height="24" fill="#fff"/>
              <path d="${CLOUD}" transform="${cloudTransform}" fill="#000" stroke="#000" stroke-width="3.2"/></mask>
            <g mask="url(#${id})">${back}</g>
            <path d="${CLOUD}" transform="${cloudTransform}"/>`;
  }

  // Cloud shifted up to leave room for precipitation below.
  const RAISED = "translate(1.2 -2.6) scale(0.9)";
  const cloudUp = `<path d="${CLOUD}" transform="${RAISED}"/>`;

  const ICONS = {
    clearDay:   () => sunShape(12, 12, 4.2),
    clearNight: () => moonShape("translate(0.6 0.4)"),
    partlyDay:  () => behindCloud(sunShape(8.4, 8.2, 2.9), "translate(3 3.4) scale(0.86)"),
    partlyNight:() => behindCloud(moonShape("translate(0.4 0.2) scale(0.56)"), "translate(3 3.4) scale(0.86)"),
    cloudy:     () => behindCloud(`<path d="${CLOUD}" transform="translate(7 0.4) scale(0.68)" opacity="0.55"/>`, "translate(0 1.6) scale(0.92)"),
    fog:        () => `<path d="${CLOUD}" transform="${RAISED}"/>
                       <g opacity="0.75"><line x1="4" y1="20.6" x2="17" y2="20.6"/><line x1="8" y1="23.2" x2="21" y2="23.2"/></g>`,
    drizzle:    () => cloudUp + `<g class="wi-rain"><line x1="8.5" y1="20" x2="8" y2="21.4"/><line x1="12.5" y1="21.4" x2="12" y2="22.8"/><line x1="16.5" y1="20" x2="16" y2="21.4"/></g>`,
    rain:       () => cloudUp + `<g class="wi-rain"><line x1="8.6" y1="19.6" x2="7.4" y2="23"/><line x1="12.6" y1="19.6" x2="11.4" y2="23"/><line x1="16.6" y1="19.6" x2="15.4" y2="23"/></g>`,
    snow:       () => cloudUp + `<g class="wi-snow"><circle cx="8" cy="20.6" r="0.9"/><circle cx="12" cy="22.6" r="0.9"/><circle cx="16" cy="20.6" r="0.9"/></g>`,
    thunder:    () => cloudUp + `<path class="wi-bolt" d="M12.8 16.6 10.4 20.4h3.2l-1.8 3.2"/>`,
  };

  // WMO weather code -> icon name
  function nameFor(code, isDay) {
    if (code === 0) return isDay ? "clearDay" : "clearNight";
    if (code === 1 || code === 2) return isDay ? "partlyDay" : "partlyNight";
    if (code === 3) return "cloudy";
    if (code === 45 || code === 48) return "fog";
    if (code >= 51 && code <= 57) return "drizzle";
    if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return "rain";
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
    if (code >= 95) return "thunder";
    return "cloudy";
  }

  const LABELS = {
    clearDay: "Clear", clearNight: "Clear night", partlyDay: "Partly cloudy", partlyNight: "Partly cloudy",
    cloudy: "Cloudy", fog: "Fog", drizzle: "Drizzle", rain: "Rain", snow: "Snow", thunder: "Thunderstorm",
  };

  const UI = {
    menu: `<path d="M4 6.5h16M4 12h16M4 17.5h16"/>`,
    home: `<path d="M3.5 10.5 12 3.5l8.5 7"/><path d="M5.5 9v11h4.5v-6h4v6h4.5V9"/>`,
    dashboard: `<rect x="3.5" y="3.5" width="7" height="9" rx="1.6"/><rect x="13.5" y="3.5" width="7" height="5" rx="1.6"/>
                <rect x="13.5" y="11.5" width="7" height="9" rx="1.6"/><rect x="3.5" y="15.5" width="7" height="5" rx="1.6"/>`,
    map: `<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17"/><path d="M12 3.5c2.6 2.4 3.8 5.2 3.8 8.5s-1.2 6.1-3.8 8.5c-2.6-2.4-3.8-5.2-3.8-8.5s1.2-6.1 3.8-8.5z"/>`,
    settings: `<path d="M4 7h3.5M11.5 7H20M4 17h8.5M16.5 17H20"/><circle cx="9.5" cy="7" r="2"/><circle cx="14.5" cy="17" r="2"/>`,
    refresh: `<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4h-4"/>`,
    arrow: `<path d="M5 12h14M13 6l6 6-6 6"/>`,
    // Detail tile icons
    air: `<path d="M3 8.5h10.5a3 3 0 1 0-3-3M3 12.5h15a3 3 0 1 1-3 3M3 16.5h7"/>`,
    uv: `<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M2.5 12h2M19.5 12h2M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>`,
    sunrise: `<path d="M3.5 18.5h17M7 18.5a5 5 0 0 1 10 0M12 3.5v5.5M9.2 6.2 12 3.5l2.8 2.7"/>`,
    wind: `<path d="M3 9h11.5a3 3 0 1 0-3-3M3 15h15a3 3 0 1 1-3 3"/>`,
    rain: `<path d="M12 3.5s-6 6.6-6 10.5a6 6 0 0 0 12 0c0-3.9-6-10.5-6-10.5z"/>`,
    feels: `<path d="M14 14.6V5a2 2 0 0 0-4 0v9.6a4 4 0 1 0 4 0z"/><path d="M12 9v7"/>`,
    humidity: `<path d="M12 3.5s-6 6.6-6 10.5a6 6 0 0 0 12 0c0-3.9-6-10.5-6-10.5z"/><path d="M9.5 16.5l5-5M10 12.2h.01M14 16h.01"/>`,
    pressure: `<path d="M4.5 17.5a8 8 0 1 1 15 0"/><path d="M12 13.5l3.5-3.5"/><circle cx="12" cy="13.5" r="1"/>`,
    // Location and alerts
    locate: `<circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3"/>`,
    warning: `<path d="M10.3 4.2 2.9 17.4A2 2 0 0 0 4.6 20.4h14.8a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z"/><path d="M12 9.5v4.5M12 17h.01"/>`,
    close: `<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>`,
    // Search, sharing and comparing
    mic: `<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5v3.5M8.5 21h7"/>`,
    share: `<circle cx="18" cy="5.5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="M8.2 10.8l7.6-4.1M8.2 13.2l7.6 4.1"/>`,
    compare: `<rect x="3.5" y="4" width="7" height="16" rx="1.8"/><rect x="13.5" y="4" width="7" height="16" rx="1.8"/><path d="M6 9h2M16 9h2M6 13h2M16 13h2"/>`,
    swap: `<path d="M7 4.5 3.5 8 7 11.5M3.5 8h13M17 12.5l3.5 3.5-3.5 3.5M20.5 16h-13"/>`,
    chat: `<path d="M4.5 5h15A1.5 1.5 0 0 1 21 6.5v9a1.5 1.5 0 0 1-1.5 1.5H10l-4.5 3.5V17h-1A1.5 1.5 0 0 1 3 15.5v-9A1.5 1.5 0 0 1 4.5 5z"/><path d="M7.5 9.5h9M7.5 12.8h6"/>`,
    // Tips
    umbrella: `<path d="M3 12a9 9 0 0 1 18 0z"/><path d="M12 12v6.5a2 2 0 0 1-4 0M12 3v-0.5"/>`,
    shirt: `<path d="M8.5 3.5 4 6l-1.5 4.5 3 1V20.5h13v-9l3-1L20 6l-4.5-2.5a3.5 3.5 0 0 1-7 0z"/>`,
    heart: `<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/><path d="M7.5 12.5h2.5l1.5-2.5 2 4 1.5-1.5h2"/>`,
    walk: `<circle cx="13" cy="4.5" r="1.8"/><path d="M10 21l2.2-6.2L15 17v4M9 12.5l1.8-5 3.6 1.2 2.1 3.3M12.2 14.8 10.8 7.5M7 11l3.8-3.5"/>`,
  };

  return {
    weather(code, isDay = true) {
      const name = nameFor(code, isDay);
      return svg(ICONS[name](), LABELS[name]);
    },
    sun: () => svg(sunShape(12, 12, 4.2), "Sun"),
    moon: () => svg(moonShape("translate(0.6 0.4)"), "Moon"),
    pin: () => svg(`<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>`, "Location"),
    // Decorative interface icons; the surrounding control carries the accessible label
    ui: (name) => svg(UI[name] || "", "").replace('role="img" aria-label=""', 'aria-hidden="true"'),
  };
})();
