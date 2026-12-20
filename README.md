# Weather App

A full-stack weather dashboard: search any city, see current weather, the next 12 hours, a 7-day chart, a 10-day forecast, the city's live local time, weather alerts, health advice (air quality, heat and cold), an "Ask about the weather" chat, rain for the next 2 hours, and save favourite cities. On the first visit it asks which city to show (or uses your location, if you allow it). It can be installed as an app, works offline with the last weather it loaded, and refreshes itself every 15 minutes. Search by typing or by voice (mic button, where the browser supports it).

Pages (hash routes, so links and the Back button work):

| Route | Page |
|---|---|
| `#/home` | Home: current city at a glance, alerts, next 2 hours of rain, today's tips, saved cities, popular cities |
| `#/dashboard` | Full dashboard for the selected city |
| `#/map` | World map: pick a major city or any point |
| `#/compare` | Two cities side by side |
| `#/settings` | Theme, units, animated background, home city |
| `#/city?name=London&lat=51.51&lon=-0.13` | Shared link: opens that city on Home (made by the Share button) |

- **Frontend:** HTML, CSS, JavaScript (`public/`)
- **Backend:** Node.js + Express (`server/`)
- **Storage:** saved cities and settings are kept in each visitor's browser (`localStorage`)
- **Weather data:** [Open-Meteo](https://open-meteo.com/) (free, no API key). The browser asks Open-Meteo directly, so each visitor uses their own free daily allowance; the server's `/api/weather` gives the same answer as a backup.
- **City list:** [GeoNames](https://www.geonames.org/) (CC BY 4.0)
- **Maps:** [Leaflet](https://leafletjs.com/) with Esri's Dark/Light Gray Canvas tiles (attribution shown on the map)

## Run it

Requires Node.js 22.13 or newer.

```bash
npm install      # first time only
npm run dev      # restarts automatically when you change a server file
# or
npm start        # plain start
```

Then open http://localhost:3000

## Put it online (Render)

1. Push this folder to a GitHub repository.
2. On [render.com](https://render.com): **New → Blueprint** and pick the repository; `render.yaml` holds the settings.
   Or **New → Web Service**, pick the repository, then set
   - Build command: `npm install`
   - Start command: `npm start`
   - Instance type: Free
3. Render gives the site an https address such as `https://your-app.onrender.com`.
   Every `git push` to the main branch redeploys it.

On the free plan the server sleeps after 15 minutes without visitors; the next visit takes about a minute to wake it.
Open-Meteo is free for non-commercial use.

## Project structure

```
WEATHER APP/
├── server/                 BACKEND (runs in Node.js)
│   ├── server.js           entry point: sets up Express and connects the routes
│   ├── routes/
│   │   ├── weather.js      GET /api/weather   - weather for one city
│   │   ├── suggest.js      GET /api/suggest   - search-box suggestions
│   │   ├── cities.js       GET /api/cities    - weather for saved cities
│   │   └── map.js          GET /api/map/... - world map cities, name a clicked point
│   └── utils/
│       ├── cache.js        remembers answers for a few minutes (faster, fewer API calls)
│       ├── cityData.js     the local city list, distances, nearest city
│       └── rateLimit.js    limits API requests per visitor (120 a minute)
├── public/                 FRONTEND (runs in the browser)
│   ├── index.html          page structure
│   ├── manifest.webmanifest app name, icons and colours (for installing)
│   ├── sw.js               service worker: offline copies of the app and weather
│   ├── icons/              app icons
│   ├── css/style.css       styling + responsive layout
│   └── js/
│       ├── app.js          page router, API calls, rendering, settings
│       ├── ask.js          "Ask about the weather" chat (answers from the forecast)
│       ├── weather-core.js asks Open-Meteo and shapes the answer (also used by the server)
│       ├── icons.js        weather line icons (SVG)
│       ├── background.js   animated weather background (canvas)
│       └── map.js          mini map + world map page (Leaflet)
├── data/
│   └── cities.json         ~4000 larger cities for suggestions and naming your location
├── package.json            project info, scripts and dependencies
└── README.md
```

## API

| Method | Address | What it does |
|---|---|---|
| GET | `/api/weather?city=London` | Weather for a city (also accepts `lat`, `lon`, `country`), with `alerts` and `nextRain` |
| GET | `/api/suggest?q=lo` | Up to 8 city suggestions from the local list |
| GET | `/api/cities?lat=13.08,51.51&lon=80.27,-0.13` | Current weather for saved cities (up to 12) |
| GET | `/api/map/cities` | Up to 3 major cities per country (world map markers) |
| GET | `/api/map/place?lat=8.18&lon=77.43` | A name for any point on the map |
