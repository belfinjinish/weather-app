// Animated weather background on a full-screen canvas (#weather-bg), plus date-based festival effects.
// Public API: window.WeatherBackground { setWeather, setEnabled, isEnabled, getSeason, setTheme }.
// The sky gradient is fixed per theme; only the weather effects vary with conditions.

(() => {
  const canvas = document.getElementById("weather-bg");
  const ctx = canvas.getContext("2d");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  let enabled = localStorage.getItem("bgAnimation") !== "off";

  // Theme blend: 0 = dark, 1 = light. lightNow eases toward lightTarget.
  let lightTarget = document.documentElement.dataset.theme === "light" ? 1 : 0;
  let lightNow = lightTarget;
  let W = 0, H = 0, dpr = 1;
  let time = 0;          // animation time in seconds
  let lastFrame = 0;
  let running = false;

  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp01 = (v) => Math.max(0, Math.min(1, v));

  // ---------- Sky gradient per theme: [top, bottom] RGB ----------
  const SKY = {
    dark:  [[30, 40, 42],    [13, 14, 17]],   // bottom matches the page --bg (#0d0e11)
    light: [[200, 215, 232], [172, 190, 214]],
  };

  // ---------- Weather code -> scene ----------
  // Each effect has a level in 0..1; rendered levels ease toward the target scene.
  function sceneFor(code, isDay) {
    const d = isDay;
    const s = { sun: 0, moon: 0, stars: 0, clouds: 0, dark: 0, rain: 0, snow: 0, fog: 0, storm: 0 };
    const is = (...codes) => codes.includes(code);

    if (is(0, 1))        return { ...s, sun: d ? 1 : 0, moon: d ? 0 : 1, stars: d ? 0 : 1, clouds: code === 1 ? 0.2 : 0 };
    if (is(2))           return { ...s, sun: d ? 0.75 : 0, moon: d ? 0 : 0.8, stars: d ? 0 : 0.6, clouds: 0.45 };
    if (is(3))           return { ...s, clouds: 1, dark: 0.3 };
    if (is(45, 48))      return { ...s, clouds: 0.3, fog: 1 };
    if (is(51, 53, 55, 56, 57)) return { ...s, clouds: 0.8, dark: 0.3, rain: 0.3 };
    if (is(61, 63, 66, 80, 81)) return { ...s, clouds: 0.9, dark: 0.5, rain: 0.65 };
    if (is(65, 67, 82))  return { ...s, clouds: 1, dark: 0.6, rain: 1 };
    if (is(71, 73, 77, 85)) return { ...s, clouds: 0.7, dark: 0.1, snow: 0.6 };
    if (is(75, 86))      return { ...s, clouds: 0.9, dark: 0.15, snow: 1 };
    if (is(95, 96, 99))  return { ...s, clouds: 1, dark: 0.85, rain: 1, storm: 1 };
    return { ...s, clouds: 0.4 };
  }

  // ---------- Festival calendar ----------
  // Dates are encoded as month*100 + day (1218 = 18 Dec). A range may wrap New Year (from > to).
  const SEASONS = [
    { id: "christmas", from: 1218, to: 1230, greeting: "🎄 Merry Christmas!" },
    { id: "newyear",   from: 1231, to: 101,  greeting: "🎆 Happy New Year!" },
    { id: "valentine", from: 214,  to: 214,  greeting: "💝 Happy Valentine's Day!" },
  ];

  function detectSeason() {
    // ?season=<id> forces a festival for testing; ?season=none disables it.
    const forced = new URLSearchParams(window.location.search).get("season");
    if (forced) return SEASONS.find((s) => s.id === forced) || null;

    const today = new Date();
    const md = (today.getMonth() + 1) * 100 + today.getDate();
    return SEASONS.find((s) =>
      s.from <= s.to ? md >= s.from && md <= s.to : md >= s.from || md <= s.to
    ) || null;
  }
  let season = detectSeason();
  const isSeason = (id) => season && season.id === id;

  // target: desired levels. now: rendered levels, eased toward target each frame.
  let target = { ...sceneFor(-1, false), festive: season ? 1 : 0 };
  const now = { ...target, festive: 0 };
  const LEVELS = ["sun", "moon", "stars", "clouds", "dark", "rain", "snow", "fog", "storm", "festive"];

  // ---------- Pre-rendered sprites (drawn once, reused every frame) ----------
  function makeCloudSprite(shade) {
    const c = document.createElement("canvas");
    c.width = 420; c.height = 300;   // tall enough that blurred puffs aren't clipped
    const g = c.getContext("2d");
    g.filter = "blur(10px)";
    const puffs = [[110, 170, 70], [190, 140, 90], [280, 160, 75], [340, 180, 55], [70, 190, 50], [220, 190, 80]];
    for (const [x, y, r] of puffs) {
      const jitter = rand(0.85, 1.15);
      const grad = g.createRadialGradient(x, y, 0, x, y, r * jitter);
      grad.addColorStop(0, `rgba(${shade},0.95)`);
      grad.addColorStop(1, `rgba(${shade},0)`);
      g.fillStyle = grad;
      g.beginPath();
      g.arc(x, y, r * jitter, 0, Math.PI * 2);
      g.fill();
    }
    return c;
  }
  function makeFogSprite() {
    const c = document.createElement("canvas");
    c.width = 512; c.height = 128;
    const g = c.getContext("2d");
    g.filter = "blur(16px)";
    g.fillStyle = "rgba(210,215,225,0.55)";
    g.beginPath();
    g.ellipse(256, 64, 220, 34, 0, 0, Math.PI * 2);
    g.fill();
    return c;
  }

  const lightClouds = [0, 1, 2].map(() => makeCloudSprite("235,240,248"));
  const darkClouds = [0, 1, 2].map(() => makeCloudSprite("70,76,92"));
  const fogSprite = makeFogSprite();

  // ---------- Particles ----------
  const MAX = { stars: 170, clouds: 12, rain: 480, snow: 260, motes: 26, fog: 6, hearts: 24 };
  let stars = [], clouds = [], drops = [], flakes = [], motes = [], fogBands = [];
  let splashes = [];
  let hearts = [], rockets = [], sparks = [], nextRocket = 1;
  let shootingStar = null, nextShootingStar = 4;
  let flash = 0, bolt = null, nextStrike = 2;

  function init() {
    stars = Array.from({ length: MAX.stars }, () => ({
      x: rand(0, W), y: rand(0, H * 0.75), r: rand(0.4, 1.5), phase: rand(0, 6.28), speed: rand(0.6, 2.2),
    }));
    clouds = Array.from({ length: MAX.clouds }, (_, i) => ({
      x: rand(-0.3 * W, W), y: rand(-0.05 * H, 0.45 * H), scale: rand(0.6, 1.4),
      speed: rand(6, 18), sprite: i % 3, alpha: rand(0.55, 0.95),
    }));
    drops = Array.from({ length: MAX.rain }, () => newDrop(true));
    flakes = Array.from({ length: MAX.snow }, () => newFlake(true));
    motes = Array.from({ length: MAX.motes }, () => ({
      x: rand(0, W), y: rand(0, H), r: rand(2, 6), speed: rand(4, 14), phase: rand(0, 6.28),
    }));
    fogBands = Array.from({ length: MAX.fog }, (_, i) => ({
      x: rand(-W, W), y: H * (0.15 + i * 0.15) + rand(-30, 30), w: rand(1.2, 2) * W, h: rand(120, 220), speed: rand(8, 20),
    }));
    splashes = [];

    hearts = Array.from({ length: MAX.hearts }, () => ({
      x: rand(0, W), y: rand(0, H), size: rand(10, 22), speed: rand(18, 40), phase: rand(0, 6.28), hue: rand(330, 360),
    }));
    rockets = [];
    sparks = [];
  }
  function newDrop(anywhere) {
    return { x: rand(-0.2 * W, W), y: anywhere ? rand(-H, H) : rand(-120, -20), len: rand(12, 26), speed: rand(900, 1400) };
  }
  function newFlake(anywhere) {
    return { x: rand(0, W), y: anywhere ? rand(-H, H) : rand(-40, -5), r: rand(1, 3.4), speed: rand(25, 70), phase: rand(0, 6.28), drift: rand(10, 35) };
  }

  // ---------- Sizing ----------
  function resize() {
    const widthChanged = window.innerWidth !== W;
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);   // capped to limit fill cost on high-DPI screens
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Phones change only the height when the address bar hides; keep the particles where they are.
    if (widthChanged) init();
    if (!isAnimating()) drawStill();
  }

  // ---------- Update ----------
  function update(dt) {
    const k = Math.min(1, dt * 1.2);
    lightNow += (lightTarget - lightNow) * Math.min(1, dt * 3);
    for (const key of LEVELS) now[key] += (target[key] - now[key]) * k;

    const wind = 0.18 + now.storm * 0.2;

    for (const c of clouds) {
      c.x += c.speed * (1 + now.storm) * dt;
      const w = W * 0.38 * c.scale;
      if (c.x > W + 20) { c.x = -w - rand(0, 200); c.y = rand(-0.05 * H, 0.45 * H); }
    }

    const activeDrops = Math.round(MAX.rain * now.rain);
    for (let i = 0; i < activeDrops; i++) {
      const d = drops[i];
      d.y += d.speed * dt;
      d.x += d.speed * wind * dt;
      if (d.y > H) {
        if (splashes.length < 60 && Math.random() < 0.35) splashes.push({ x: d.x, y: H - rand(0, 40), life: 1 });
        drops[i] = newDrop(false);
      }
    }
    for (const s of splashes) s.life -= dt * 3;
    splashes = splashes.filter((s) => s.life > 0);

    const activeFlakes = Math.round(MAX.snow * now.snow);
    for (let i = 0; i < activeFlakes; i++) {
      const f = flakes[i];
      f.y += f.speed * dt;
      f.x += Math.sin(time * 0.8 + f.phase) * f.drift * dt;
      if (f.y > H + 5) flakes[i] = newFlake(false);
      if (f.x > W + 5) f.x = -5;
      if (f.x < -5) f.x = W + 5;
    }

    for (const m of motes) {
      m.y -= m.speed * dt;
      m.x += Math.sin(time * 0.5 + m.phase) * 6 * dt;
      if (m.y < -10) { m.y = H + 10; m.x = rand(0, W); }
    }

    for (const b of fogBands) {
      b.x += b.speed * dt;
      if (b.x > W) b.x = -b.w;
    }

    // Shooting stars on clear nights
    if (now.stars > 0.6 && time > nextShootingStar && !shootingStar) {
      shootingStar = { x: rand(W * 0.1, W * 0.7), y: rand(0, H * 0.3), vx: rand(500, 750), vy: rand(180, 260), life: 1 };
      nextShootingStar = time + rand(5, 11);
    }
    if (shootingStar) {
      shootingStar.x += shootingStar.vx * dt;
      shootingStar.y += shootingStar.vy * dt;
      shootingStar.life -= dt * 1.4;
      if (shootingStar.life <= 0) shootingStar = null;
    }

    // Lightning: screen flash plus a jagged bolt
    if (now.storm > 0.5 && time > nextStrike) {
      flash = 1;
      bolt = makeBolt();
      nextStrike = time + rand(3, 8);
      if (Math.random() < 0.5) setTimeout(() => { flash = 0.7; }, 140);   // occasional double flash
    }
    flash = Math.max(0, flash - dt * 2.8);
    if (bolt) { bolt.life -= dt * 4; if (bolt.life <= 0) bolt = null; }

    updateFestival(dt);
  }

  // ---------- Festival update ----------
  function updateFestival(dt) {
    if (isSeason("valentine")) {
      for (const h of hearts) {
        h.y -= h.speed * dt;
        h.x += Math.sin(time * 0.8 + h.phase) * 12 * dt;
        if (h.y < -30) { h.y = H + 30; h.x = rand(0, W); }
      }
    }

    if (isSeason("newyear")) {
      if (now.festive > 0.5 && time > nextRocket) {
        rockets.push({ x: rand(W * 0.15, W * 0.85), y: H + 10, vy: -rand(H * 0.7, H * 0.95), top: rand(H * 0.12, H * 0.42), hue: rand(0, 360) });
        nextRocket = time + rand(0.5, 1.3);
      }
      for (const r of rockets) {
        r.y += r.vy * dt;
        if (r.y <= r.top) {
          r.done = true;
          const count = Math.round(rand(60, 90));
          for (let i = 0; i < count; i++) {
            const angle = rand(0, Math.PI * 2), speed = rand(60, 250);
            sparks.push({
              x: r.x, y: r.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
              life: 1, decay: rand(0.45, 0.8), hue: r.hue + rand(-20, 20),
            });
          }
        }
      }
      rockets = rockets.filter((r) => !r.done);
      // Sparks: drag, gravity, fade
      for (const s of sparks) {
        s.vx *= 0.985;
        s.vy = s.vy * 0.985 + 90 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.life -= s.decay * dt;
      }
      sparks = sparks.filter((s) => s.life > 0);
      if (sparks.length > 1200) sparks = sparks.slice(-1200);
    }
  }

  function makeBolt() {
    const points = [];
    let x = rand(W * 0.15, W * 0.85), y = 0;
    points.push([x, y]);
    while (y < H * rand(0.45, 0.7)) {
      x += rand(-40, 40);
      y += rand(25, 55);
      points.push([x, y]);
    }
    return { points, life: 1 };
  }

  // ---------- Draw ----------
  const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

  // White particles (snow, stars) are tinted slate on the light theme so they stay visible.
  const SLATE = [92, 116, 150];
  const ink = (a = 1) => rgb([255, 255, 255].map((v, i) => v + (SLATE[i] - v) * lightNow), a);

  function draw() {
    // 1. Sky
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    const mix = (d, l) => d.map((v, i) => v + (l[i] - v) * lightNow);
    sky.addColorStop(0, rgb(mix(SKY.dark[0], SKY.light[0])));
    sky.addColorStop(1, rgb(mix(SKY.dark[1], SKY.light[1])));
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    const cx = W * 0.82, cy = H * 0.16;   // sun/moon position

    // 2. Stars and shooting star
    if (now.stars > 0.01) {
      ctx.fillStyle = ink();
      for (const s of stars) {
        ctx.globalAlpha = now.stars * (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(time * s.speed + s.phase)));
        ctx.fillRect(s.x, s.y, s.r, s.r);
      }
      ctx.globalAlpha = 1;
      if (shootingStar) {
        const s = shootingStar;
        const tail = ctx.createLinearGradient(s.x, s.y, s.x - s.vx * 0.18, s.y - s.vy * 0.18);
        tail.addColorStop(0, `rgba(255,255,255,${0.9 * s.life * now.stars})`);
        tail.addColorStop(1, "rgba(255,255,255,0)");
        ctx.strokeStyle = tail;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x - s.vx * 0.18, s.y - s.vy * 0.18);
        ctx.stroke();
      }
    }

    // 3. Moon
    if (now.moon > 0.01) {
      const glow = ctx.createRadialGradient(cx, cy, 20, cx, cy, 220);
      glow.addColorStop(0, `rgba(200,215,255,${0.22 * now.moon})`);
      glow.addColorStop(1, "rgba(200,215,255,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(cx - 220, cy - 220, 440, 440);
      ctx.globalAlpha = now.moon;
      ctx.fillStyle = "#e9edf6";
      ctx.beginPath(); ctx.arc(cx, cy, 34, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "rgba(170,180,200,0.35)";   // craters
      for (const [dx, dy, r] of [[-10, -8, 7], [9, 6, 5], [-4, 13, 4], [12, -12, 3]]) {
        ctx.beginPath(); ctx.arc(cx + dx, cy + dy, r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // 4. Sun: glow, rotating rays, light motes
    if (now.sun > 0.01) {
      const pulse = 1 + Math.sin(time * 0.8) * 0.05;
      const glow = ctx.createRadialGradient(cx, cy, 10, cx, cy, Math.max(W, H) * 0.45 * pulse);
      glow.addColorStop(0, `rgba(255,214,140,${0.45 * now.sun})`);
      glow.addColorStop(0.25, `rgba(255,190,110,${0.14 * now.sun})`);
      glow.addColorStop(1, "rgba(255,190,110,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(time * 0.03);
      ctx.fillStyle = `rgba(255,230,180,${0.05 * now.sun})`;
      for (let i = 0; i < 12; i++) {
        ctx.rotate((Math.PI * 2) / 12);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.max(W, H), -40);
        ctx.lineTo(Math.max(W, H), 40);
        ctx.fill();
      }
      ctx.restore();

      const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, 52);
      core.addColorStop(0, `rgba(255,250,230,${now.sun})`);
      core.addColorStop(0.6, `rgba(255,220,150,${0.9 * now.sun})`);
      core.addColorStop(1, "rgba(255,200,120,0)");
      ctx.fillStyle = core;
      ctx.beginPath(); ctx.arc(cx, cy, 52, 0, Math.PI * 2); ctx.fill();

      ctx.fillStyle = "#ffe9c2";
      for (const m of motes) {
        ctx.globalAlpha = now.sun * (0.06 + 0.06 * Math.sin(time + m.phase));
        ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // 5. Clouds: fade in one at a time as the level rises
    if (now.clouds > 0.01) {
      clouds.forEach((c, i) => {
        const visible = clamp01(now.clouds * MAX.clouds - i);
        if (visible <= 0) return;
        const w = W * 0.38 * c.scale, h = w * (300 / 420);
        ctx.globalAlpha = c.alpha * visible * (1 - now.dark);
        ctx.drawImage(lightClouds[c.sprite], c.x, c.y, w, h);
        ctx.globalAlpha = c.alpha * visible * now.dark;
        ctx.drawImage(darkClouds[c.sprite], c.x, c.y, w, h);
      });
      ctx.globalAlpha = 1;
    }

    // 6. Lightning
    if (flash > 0.01) {
      ctx.fillStyle = `rgba(220,225,255,${flash * 0.32})`;
      ctx.fillRect(0, 0, W, H);
    }
    if (bolt) {
      ctx.strokeStyle = `rgba(235,240,255,${bolt.life})`;
      ctx.lineWidth = 2.5;
      ctx.shadowColor = "rgba(180,190,255,0.9)";
      ctx.shadowBlur = 18;
      ctx.beginPath();
      bolt.points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    // 7. Rain: batched into a single path and stroke
    const activeDrops = Math.round(MAX.rain * now.rain);
    if (activeDrops > 0) {
      const wind = 0.18 + now.storm * 0.2;
      // darker drops on the light theme
      ctx.strokeStyle = lightNow > 0.5 ? "rgba(60,85,120,0.35)" : "rgba(180,200,235,0.38)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let i = 0; i < activeDrops; i++) {
        const d = drops[i];
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x - d.len * wind, d.y - d.len);
      }
      ctx.stroke();

      ctx.strokeStyle = "rgba(190,210,240,0.35)";
      for (const s of splashes) {
        ctx.globalAlpha = s.life;
        ctx.beginPath();
        ctx.ellipse(s.x, s.y, (1 - s.life) * 10 + 2, (1 - s.life) * 3 + 1, 0, Math.PI, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // 8. Snow
    const activeFlakes = Math.round(MAX.snow * now.snow);
    if (activeFlakes > 0) {
      ctx.fillStyle = ink(0.85);
      ctx.beginPath();
      for (let i = 0; i < activeFlakes; i++) {
        const f = flakes[i];
        ctx.moveTo(f.x + f.r, f.y);
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      }
      ctx.fill();
    }

    // 9. Fog
    if (now.fog > 0.01) {
      for (const b of fogBands) {
        ctx.globalAlpha = now.fog * 0.8;
        ctx.drawImage(fogSprite, b.x, b.y - b.h / 2, b.w, b.h);
        ctx.drawImage(fogSprite, b.x + b.w * 0.9, b.y - b.h / 2 + 20, b.w, b.h);
      }
      ctx.globalAlpha = 1;
    }

    // 10. Festival effects
    if (now.festive > 0.01) drawFestival();
  }

  // ---------- Festival drawing ----------
  function drawFestival() {
    const a = now.festive;

    if (isSeason("christmas")) drawChristmasLights(a);

    if (isSeason("valentine")) {
      for (const h of hearts) {
        ctx.fillStyle = `hsla(${h.hue},85%,65%,${0.35 * a})`;
        ctx.beginPath();
        heartPath(h.x, h.y, h.size);
        ctx.fill();
      }
    }

    if (isSeason("newyear")) {
      ctx.globalCompositeOperation = "lighter";   // additive blending for overlapping sparks
      ctx.fillStyle = `rgba(255,230,180,${0.9 * a})`;
      for (const r of rockets) ctx.fillRect(r.x - 1, r.y, 2, 10);
      for (const s of sparks) {
        ctx.fillStyle = `hsla(${s.hue | 0},100%,65%,${Math.max(0, s.life) * a})`;
        ctx.fillRect(s.x, s.y, 2.2, 2.2);
      }
      ctx.globalCompositeOperation = "source-over";
    }
  }

  // Twinkling string lights hung in arcs across the top edge
  function drawChristmasLights(a) {
    const spans = Math.max(2, Math.round(W / 420));
    const spanW = W / spans;
    const top = 2, sag = 30;
    const colors = [[255, 80, 80], [255, 200, 70], [80, 220, 130], [100, 170, 255]];

    ctx.strokeStyle = `rgba(25,35,30,${0.9 * a})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let s = 0; s < spans; s++) {
      ctx.moveTo(s * spanW, top);
      ctx.quadraticCurveTo(s * spanW + spanW / 2, top + sag * 2, (s + 1) * spanW, top);
    }
    ctx.stroke();

    // Bulbs are placed along each quadratic Bezier span
    const perSpan = Math.max(6, Math.round(spanW / 38));
    let i = 0;
    for (let s = 0; s < spans; s++) {
      const x0 = s * spanW, x1 = s * spanW + spanW / 2, x2 = (s + 1) * spanW;
      for (let j = 1; j < perSpan; j++) {
        const t = j / perSpan, u = 1 - t;
        const x = u * u * x0 + 2 * u * t * x1 + t * t * x2;
        const y = u * u * top + 2 * u * t * (top + sag * 2) + t * t * top + 6;
        const c = colors[i % colors.length];
        const twinkle = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(time * 2.4 + i * 1.7));
        ctx.globalAlpha = a * twinkle;
        ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},0.25)`;
        ctx.beginPath(); ctx.arc(x, y, 10, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
        ctx.beginPath(); ctx.ellipse(x, y, 3.2, 4.5, 0, 0, Math.PI * 2); ctx.fill();
        i++;
      }
    }
    ctx.globalAlpha = 1;
  }

  function heartPath(x, y, s) {
    ctx.moveTo(x, y + s * 0.3);
    ctx.bezierCurveTo(x, y, x - s * 0.5, y, x - s * 0.5, y + s * 0.3);
    ctx.bezierCurveTo(x - s * 0.5, y + s * 0.6, x, y + s * 0.8, x, y + s);
    ctx.bezierCurveTo(x, y + s * 0.8, x + s * 0.5, y + s * 0.6, x + s * 0.5, y + s * 0.3);
    ctx.bezierCurveTo(x + s * 0.5, y, x, y, x, y + s * 0.3);
  }

  // ---------- Animation loop ----------
  function frame(ts) {
    if (!isAnimating()) { running = false; return; }
    const dt = Math.min(0.05, (ts - lastFrame) / 1000 || 0);   // capped to avoid large jumps after the tab was hidden
    lastFrame = ts;
    time += dt;
    update(dt);
    draw();
    requestAnimationFrame(frame);
  }

  const isAnimating = () => enabled && !reduceMotion.matches;

  function start() {
    if (running || !isAnimating()) return;
    running = true;
    lastFrame = performance.now();
    requestAnimationFrame(frame);
  }

  // Static frame, used when animation is disabled or reduced motion is preferred
  function drawStill() {
    for (const key of LEVELS) now[key] = target[key];
    lightNow = lightTarget;
    flash = 0; bolt = null; shootingStar = null; splashes = [];
    draw();
  }

  // ---------- Public API (used by app.js) ----------
  window.WeatherBackground = {
    setWeather(code, isDay) {
      season = detectSeason();   // re-evaluated in case the date changed while the page was open
      target = { ...sceneFor(code, isDay), festive: season ? 1 : 0 };
      if (isAnimating()) start();
      else drawStill();
    },
    setEnabled(on) {
      enabled = on;
      localStorage.setItem("bgAnimation", on ? "on" : "off");
      if (on) start();
      else drawStill();
    },
    isEnabled: () => enabled,
    setTheme(theme) {
      lightTarget = theme === "light" ? 1 : 0;
      if (isAnimating()) start();
      else drawStill();
    },
    getSeason: () => season,   // active SEASONS entry or null
  };

  window.addEventListener("resize", resize);
  reduceMotion.addEventListener("change", () => (isAnimating() ? start() : drawStill()));
  resize();
  start();
})();
