// Leaflet maps: the mini map in the location card and the world map page (#/map).
// Tiles are Esri Dark/Light Gray Canvas basemaps; the attribution is required by Esri's terms.
// Public API: window.WeatherMap { update(data), show(), setTheme(theme), onPick(fn) }

(() => {
  if (!window.L) {
    console.warn("Leaflet did not load - maps are disabled.");
    window.WeatherMap = { update() {}, onPick() {}, show() {}, setTheme() {} };
    return;
  }

  const TILE_URLS = {
    dark: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
    light: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
  };
  let theme = document.documentElement.dataset.theme === "light" ? "light" : "dark";
  let miniTiles = null, worldTiles = null;
  const TILE_OPTIONS = {
    maxZoom: 16,
    attribution: 'Tiles &copy; <a href="https://www.esri.com" target="_blank" rel="noopener">Esri</a> &mdash; Esri, HERE, Garmin, &copy; OpenStreetMap contributors',
  };

  const card = document.getElementById("location-card");

  let current = null;          // { lat, lon, name }
  let pickHandler = () => {};
  let mini = null, miniMarker = null;
  let world = null, worldMarker = null, labels = null;

  // Pulsing location pin; the animation is defined by .pulse-pin in style.css
  const pulseIcon = () => L.divIcon({ className: "pulse-pin", html: "<span></span>", iconSize: [18, 18] });

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // ---------- Mini map ----------
  function update(d) {
    current = { lat: d.latitude, lon: d.longitude, name: d.city };
    const pos = [d.latitude, d.longitude];

    if (!mini) {
      // Static map with all interaction disabled; the whole card acts as a button
      mini = L.map("mini-map", {
        zoomControl: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false,
        boxZoom: false, keyboard: false, touchZoom: false, tap: false,
      });
      mini.attributionControl.setPrefix(false);
      miniTiles = L.tileLayer(TILE_URLS[theme], TILE_OPTIONS).addTo(mini);
      miniMarker = L.marker(pos, { icon: pulseIcon(), interactive: false, keyboard: false }).addTo(mini);
      new ResizeObserver(() => {
        mini.invalidateSize();
        centerMini();
      }).observe(document.getElementById("mini-map"));
    }

    centerMini();
    miniMarker.setLatLng(pos);
    if (worldMarker) {
      worldMarker.setLatLng(pos);
      worldMarker.setTooltipContent(esc(d.city));
    }
  }

  // Offset the pin right of and below center so the info box overlay does not cover it
  function centerMini() {
    if (!mini || !current) return;
    mini.setView([current.lat, current.lon], 6, { animate: false });
    const size = mini.getSize();
    mini.panBy([-size.x * 0.2, -size.y * 0.12], { animate: false });
  }

  // ---------- World map page ----------
  function buildWorldMap() {
    world = L.map("world-map", {
      worldCopyJump: true,
      minZoom: 1,
      zoomSnap: 1,               // fractional zoom levels cause visible seams between tiles
      maxBounds: [[-85, -Infinity], [85, Infinity]],
      maxBoundsViscosity: 1,
    });
    world.attributionControl.setPrefix(false);
    worldTiles = L.tileLayer(TILE_URLS[theme], TILE_OPTIONS).addTo(world);

    const pos = current ? [current.lat, current.lon] : [20, 0];
    worldMarker = L.marker(pos, { icon: pulseIcon(), zIndexOffset: 1000, keyboard: false })
      .bindTooltip(esc(current ? current.name : ""), { direction: "top", offset: [0, -10], className: "city-tip" })
      .addTo(world);

    world.on("click", onMapClick);

    // City labels are shown only from zoom 5 up to avoid clutter
    labels = L.layerGroup();
    world.on("zoomend", () => {
      if (world.getZoom() >= 5) labels.addTo(world);
      else labels.remove();
    });

    loadMajorCities();
  }

  async function loadMajorCities() {
    try {
      const res = await fetch("/api/map/cities");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const cities = await res.json();
      const renderer = L.canvas({ padding: 0.5 });   // single canvas renderer for performance
      for (const c of cities) {
        // Draw each dot on the adjacent world copies as well, otherwise the wrapped
        // copies appear empty when panning across the antimeridian.
        for (const shift of [-360, 0, 360]) {
          const dot = L.circleMarker([c.latitude, c.longitude + shift], {
            renderer,
            radius: c.rank === 0 ? 6 : 4.5,
            color: "#0f2a2a", weight: 1.5,
            fillColor: c.rank === 0 ? "#cfeaea" : "#8fc4c4", fillOpacity: 0.95,
            bubblingMouseEvents: false,   // keep dot clicks from also triggering the map click handler
          });
          dot.bindTooltip(`<strong>${esc(c.name)}</strong><br>${esc(c.country)}`, { direction: "top", offset: [0, -6], className: "city-tip" });
          dot.on("click", () => pick(c.name, c.country, c.latitude, c.longitude));
          dot.addTo(world);
        }

        labels.addLayer(
          L.marker([c.latitude, c.longitude], {
            icon: L.divIcon({ className: "city-label", html: esc(c.name), iconSize: null, iconAnchor: [-8, 6] }),
            interactive: false, keyboard: false,
          })
        );
      }
    } catch (err) {
      console.error("Could not load map cities", err);
    }
  }

  async function onMapClick(e) {
    const { lat } = e.latlng;
    const lon = e.latlng.wrap().lng;   // normalize to -180..180 after panning across world copies
    const popup = L.popup({ className: "map-popup", offset: [0, -4] })
      .setLatLng(e.latlng)
      .setContent('<span class="muted">Finding this place…</span>')
      .openOn(world);

    try {
      const res = await fetch(`/api/map/place?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const place = await res.json();
      const box = document.createElement("div");
      box.innerHTML = `
        <strong>${esc(place.name)}</strong>
        ${place.country ? `<div class="muted">${esc(place.country)}</div>` : ""}
        <div class="muted small">${lat.toFixed(2)}°, ${lon.toFixed(2)}°</div>
        <button type="button" class="popup-btn">Show weather</button>`;
      box.querySelector("button").addEventListener("click", () =>
        pick(place.name, place.country, place.latitude, place.longitude)
      );
      popup.setContent(box);
    } catch (err) {
      popup.setContent("Could not reach the server.");
    }
  }

  function pick(name, country, lat, lon) {
    world.closePopup();
    pickHandler(name, { lat, lon, country });
  }

  // Called by the router when the map page becomes visible. The map is built on first use,
  // and re-centred only when the selected city changed since the last visit.
  let shownFor = null;
  function show() {
    if (!world) buildWorldMap();
    // Leaflet must measure the container after it is visible
    requestAnimationFrame(() => {
      world.invalidateSize();
      const key = current ? `${current.lat},${current.lon}` : "none";
      if (key !== shownFor) {
        shownFor = key;
        world.setView([20, current ? current.lon : 0], window.innerWidth < 700 ? 1 : 2);
        if (current) worldMarker.setLatLng([current.lat, current.lon]);
        world.closePopup();
      }
    });
  }

  // ---------- Events ----------
  const openMapPage = () => { location.hash = "#/map"; };
  card.addEventListener("click", (e) => {
    if (e.target.closest("a")) return;   // let attribution links work normally
    openMapPage();
  });
  card.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openMapPage();
    }
  });

  function setTheme(newTheme) {
    theme = newTheme === "light" ? "light" : "dark";
    miniTiles?.setUrl(TILE_URLS[theme]);
    worldTiles?.setUrl(TILE_URLS[theme]);
  }

  window.WeatherMap = {
    update,
    show,
    setTheme,
    onPick(fn) { pickHandler = fn; },
  };
})();
