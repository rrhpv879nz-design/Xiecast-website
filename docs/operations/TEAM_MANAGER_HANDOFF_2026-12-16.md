# Team manager handoff: world towns and night symbols

Date: 2026-12-16
From: globe worker
To: team manager and all workers

## Save location

- Repository: `rrhpv879nz-design/Xiecast-website`
- Branch: `recover/world-towns-20k-night-symbols`
- Pull request: https://github.com/rrhpv879nz-design/Xiecast-website/pull/4
- Commits:
  - `6de19de` — 20,000-place layer, full popups, fully lit globe, night symbols, builder, recovery note.
  - `60c7db1` — cached-row condition fallback and **Clear night** text.

The work is on GitHub, not only in the chat or in `/tmp`. If the chat page is lost,
the branch and PR remain. Do not merge to `main` or republish until the owner approves.

## Verified

- The globe loads `weather-globe-v19.js` and `data/weather/towns-world.json`
  (20,000 places, 192 countries).
- Search finds London, Oxford, Phoenix, Sydney, Riyadh, Cairo, Kano, Johannesburg,
  Auckland and Darwin. Alice Springs is below the 20,000 population cutoff and is
  not in the list; this is documented, not hidden.
- Every town dot opens the London-style board: current temperature, condition,
  wind and gust, rain now and 24 h, humidity, UV, AQI, PM2.5/PM10, cloud, pressure,
  dew point, high/low, rain chance, sunrise/sunset, and Now / 24 hours / 7 days tabs
  when live hourly data is available.
- The globe is fully lit. The half-dark terminator and the sun marker are hidden.
- Night symbols work:
  - Phoenix at 06:22 UTC (23:22 local) shows a moon and **Clear night**.
  - Sydney at 06:22 UTC (17:22 local) shows a day cloud.
  - London and Oxford show cloud/rain symbols, not sunshine.
- Cached rows say **Cached forecast** and show the update time. The big number is
  then today's high, never a live reading.

## Still open

- The live Open-Meteo backfill for the 9,602 GeoNames places is still running and
  is being rate-limited with HTTP 429. The committed data has a real cached forecast
  for every place and live readings for the places fetched so far. Re-run
  `python3 scripts/build_world_towns.py` to finish it; the builder now derives a
  missing condition key from the first daily row.
- A missing basemap tile can show as a black rectangle while the map moves. It is a
  tile loading issue, not a data value; reload or pan redraws it.
- Do not put the CoinGecko key or any other secret in browser JS.

## Worker instructions

1. Read `AGENTS.md` and
   `docs/operations/WORLD_TOWNS_20K_RECOVERY_2026-12-16.md` before changing the globe.
2. Work on the branch above, not `main`.
3. Keep the honesty wording: cached data is labelled cached; no invented values.
4. Do not claim the live site has the 20,000 places until PR #4 is merged and Pages
   has rebuilt.
5. The horse and greyhound pedigree workers keep their own branches
   (`pedigree/horse-history-001`, `pedigree/greyhound-history-001`); do not mix
   their data into the weather page.
