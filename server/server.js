// Express entry point: serves the static frontend and mounts the API routers in ./routes.

const express = require("express");
const path = require("path");

const weatherRoutes = require("./routes/weather");
const suggestRoutes = require("./routes/suggest");
const cityRoutes = require("./routes/cities");
const mapRoutes = require("./routes/map");
const { rateLimit } = require("./utils/rateLimit");

const app = express();
const PORT = process.env.PORT || 3000;   // hosts such as Render set PORT

app.disable("x-powered-by");
app.set("trust proxy", 1);   // read the visitor's IP from the host's proxy header

app.use(express.static(path.join(__dirname, "..", "public")));
app.use("/vendor/leaflet", express.static(path.join(__dirname, "..", "node_modules", "leaflet", "dist")));

// Limits each visitor so nobody can use up the shared Open-Meteo allowance.
app.use("/api", rateLimit({ windowMs: 60 * 1000, max: 120 }));

app.use("/api/weather", weatherRoutes);
app.use("/api/suggest", suggestRoutes);
app.use("/api/cities", cityRoutes);
app.use("/api/map", mapRoutes);

app.use("/api", (req, res) => {
  res.status(404).json({ error: "Unknown API route." });
});

app.listen(PORT, (err) => {
  if (err) throw err;
  console.log(`Server running at http://localhost:${PORT}`);
});
