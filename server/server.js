// Express entry point: serves the static frontend and mounts the API routers in ./routes.

const express = require("express");
const path = require("path");

const weatherRoutes = require("./routes/weather");
const suggestRoutes = require("./routes/suggest");
const cityRoutes = require("./routes/cities");
const mapRoutes = require("./routes/map");

const app = express();
const PORT = process.env.PORT || 3000;

// Paths are resolved from __dirname so the server works regardless of the launch directory.
app.use(express.static(path.join(__dirname, "..", "public")));

// Leaflet is served straight from node_modules.
app.use("/vendor/leaflet", express.static(path.join(__dirname, "..", "node_modules", "leaflet", "dist")));

app.use(express.json());

app.use("/api/weather", weatherRoutes);
app.use("/api/suggest", suggestRoutes);
app.use("/api/cities", cityRoutes);
app.use("/api/map", mapRoutes);

// Unknown /api paths return JSON rather than Express's default HTML 404.
app.use("/api", (req, res) => {
  res.status(404).json({ error: "Unknown API route." });
});

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
