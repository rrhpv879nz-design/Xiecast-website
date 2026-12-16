# World towns: 20,000 places, full popups and night symbols

Date: 2026-12-16
Branch: `recover/world-towns-20k-night-symbols`
Page: `weather.html` (live link: `https://rrhpv879nz-design.github.io/Xiecast-website/weather.html`)

## What this restores

- A worldwide layer of **20,000 towns and cities**, not the 129 cities and 321 towns
  left on the live page.
- Every dot opens the same full weather board as London: current temperature,
  feels-like, condition, wind and gust, rain now and 24 h, humidity, UV, US AQI,
  PM2.5/PM10, cloud, pressure, dew point, today high/low, rain chance and
  sunrise/sunset. The board has Now / 24 hours / 7 days tabs.
- A **fully lit globe**. The half-dark terminator and the sun marker are hidden.
  Each place carries a local day or night symbol: sun by day, moon and stars by
  night, with rain, snow and storm versions of the night symbol.
- Search covers the 20,000 places and opens the full popup when a result is chosen.

## Files

| File | Purpose |
| --- | --- |
| `weather-globe-v19.js` | New globe script: world town loader, cached/live popup fallback, search popup, night icons, hidden terminator. |
| `weather.html` | Loads `weather-globe-v19.js`, adds a Towns & cities toggle, explains the fully lit globe. |
| `weather-globe.html` | Same script and note; keeps its existing Towns & cities toggle. |
| `data/weather/towns-world.json` | Compact world dataset. `fields` gives the column order; `places` holds one row per place. |
| `data/weather/towns-world-report.json` | Build counts: selected, with current, with forecast, without forecast, countries, live fetched/failed. |
| `scripts/build_world_towns.py` | Rebuilds the dataset from the country shards, the town shards and the GeoNames `cities15000` dump. |

## Dataset schema

`data/weather/towns-world.json`:

- `fields`: `id,name,country,region,country_code,pop,lat,lon,tz,source,temp_c,condition,condition_key,is_day,tmax_c,tmin_c,rain_mm,rain_chance_pct,wind_kmh,gust_kmh,humidity_pct,pressure_hpa,feels_c,uv,pm25,pm10,cloud_pct,now_time,days`
- `days`: seven rows, each
  `[date, high_c, low_c, rain_mm, rain_chance_pct, condition_key, condition]`.
- `coverage`: `selected`, `with_current`, `with_forecast`, `without_forecast`,
  `countries`, `live_fetched`, `live_failed`.

The first 10,193 rows come from the country shards; 321 come from the old town
shards; the rest are GeoNames `cities15000` rows. Duplicates are removed by
Geonames id, geocoding id and rounded latitude/longitude. The selection is the
20,000 largest places, so a very small village below the cutoff (for example
Alice Springs) is not on the globe. Search can be extended with the Open-Meteo
geocoding API later if the owner wants every village.

## Rebuild

```bash
python3 scripts/build_world_towns.py
```

The script downloads the GeoNames `cities15000` dump into `/tmp/geonames/` if it
is not already there. It reads `XIE_GEONAMES_CITIES` to use a different dump.

Live Open-Meteo requests are batched. The free API allows roughly 600 cost units
per minute; the builder reads the `X-RateLimit-Remaining` header and sleeps when
the remaining budget is low. A full build of the 9,602 places that had no live
weather took about 20 minutes. If the API refuses a batch, the place keeps its
cached forecast and the report records the failure. The builder never invents a
value.

## Night symbols

- `solarPosition(date)` returns the sun declination and sub-solar longitude.
- `solarAltitude(lat, lon, sun)` returns the sun altitude in degrees.
- `isDayAt(lat, lon, sun)` is true above -0.833 degrees (the standard sunrise
  and sunset threshold).
- `iconKeyFor(key, gust, isDay)` returns the `_night` key when `isDay` is 0.
- `NIGHT_ICON_KEYS` maps every day key to its night key.
- `condMoon` and `condStars` draw the moon and stars. Night rain, snow, storm,
  fog, drizzle and shower branches add the same precipitation marks as the day
  icons.
- If a cached row has `condition_key: unknown`, the page takes the first daily
  key (for example `sunny`) so the night symbol is still correct. The builder
  now does the same. At night a clear condition reads **Clear night**, not
  **Sunny**.
- The terminator fill and the sun glow/core layers are set to `visibility: none`
  with zero opacity. The Day / night checkbox was removed from both pages.

## Publish

The live site builds from `main`. This work is on
`recover/world-towns-20k-night-symbols` so it is saved without changing the live
page. To publish, review the branch, merge it to `main`, and let GitHub Pages
build. Do not push to `main` until the owner approves.

## Known limits

- The 9,602 GeoNames places had no live current reading at the first build. They
  carry a real cached forecast and the popup labels it **Cached forecast**; the
  big number is today's high, not a live reading. The final build fills the live
  readings.
- The globe shows the 20,000 largest places. Smaller villages are outside the
  cutoff.
- A missing basemap tile can appear as a black rectangle while the map is
  moving. It is a tile loading issue, not a data value; a reload or pan redraws it.
- The free Open-Meteo API is non-commercial. A paid tier must move to a paid
  Open-Meteo plan, ERA5 directly, or ECMWF Open Data before selling access.

## Helper agents started 2026-12-16

- Independent globe verifier: live counts, root cause of the 321-town limit,
  test checklist.
- Horse pedigree history worker: gaps to modern, branch
  `pedigree/horse-history-001`.
- Greyhound pedigree history worker: gaps to modern, branch
  `pedigree/greyhound-history-001`.
