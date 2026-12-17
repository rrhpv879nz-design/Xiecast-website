# XieCast website — working notes

## AI TEAM STATE — READ FIRST (2026-12-16)

- Target: **7 agents** — 5 voting workers, 1 manager, 1 separate red team. Manager and red team do not vote.
- We are **testing 3 first**; number 4 is added only after the first three are stable. The three are **pending owner confirmation**; proposed: Flight Evidence (XieFlight), Memory Keeper (horse racing), Timeline (greyhound racing).
- **Flight Evidence is XieFlight only.** Never assign it under `xiesports`.
- **The racing lane is `xiesports`.** XieFlight is flight only; never label horse or greyhound work as XieFlight.
- **Horse racing and greyhound racing are separate lanes and pages.** Never mix their records.
- The five workers are rule checks, not models. Manager and red team are currently `rules_only`; no model keys or local model files are present here.
- Full current state: `docs/AI_TEAM_STATE.md`.

## START HERE — XIE memory and plan (read before any change)

This repository is the public site for **XIE / XieCast**. The owner is a solo founder. The plan is bigger than the website:

- **XieCast** — the public, evidence-first data site: weather, flight, hazards, crypto, NFTs, pedigrees.
- **XieFlight** — flight-disruption alerts that try to warn a passenger before the airport or airline app. ADS-B is evidence; official status confirms a cancellation.
- **XieScan** — wallet and transaction reader across public chains, no account, no middleman.
- **XieSea** — multi-chain NFT reader, straight from the chains, no key, no marketplace gatekeeper.
- **XIE AI layer** — five voting workers, one tier-2 manager and one separate red team. The manager and red team do not vote.
- **Deception and security** — deception hardening and decoy cells. The owner's target is 100 decoy cells.
- **Second brain** — the shared memory for the owner and the AI team: facts, pages, sources, lessons and the owner's journal.

Rules that must not drift:

- Do not invent data, cameras or thresholds. A camera needs a real source, a real view and a stated threshold.
- Do not frame worldwide hazard work as Thailand-only. China, South America, the UK winter, Ireland and El Niño all matter. Pattaya drainage flooding is a real example.
- Do not call ADS-B a cancellation. Official airport or airline status confirms that.
- Seven agents are real today: five voting workers (Flight Evidence, Official Board, Timeline, Camera Watch, Memory Keeper), one manager and one red team. The manager and red team do not vote.
- Voting: 5-0 strong, 4-1 review, 3-2 or split escalate, official contradiction blocks. The red team challenges; it does not vote.
- The manager runs at tier 2: it can coordinate and propose, but a human approves a deploy or a passenger alert. Tier 3 at 99.9% reliability is the target, not a claim.
- Manager model: strongest deterministic reasoning model, temperature 0, structured JSON and tool use.
- Red-team model: a different model family from the workers and manager, independent context, higher temperature, no access to the manager's conclusion before it forms its own.
- Model calls use `scripts/ai_model_client.py`. Configure `XIE_MANAGER_*` and `XIE_RED_TEAM_*` (provider, key, model, URL). Missing key/model means `rules_only`, not an error.
- Local GGUF weights live in `/workspace/models`: Qwen3-8B Q4_K_M (4.68 GiB, manager) and Llama 3.1 8B Instruct Q4_K_M (4.58 GiB, red team). Total 9.27 GiB, SHA-256 verified. No GPU here; load one at a time. Tested 2026-12-15 with llama.cpp on this 4 vCPU/15 GB host: manager 55 s, red team 50 s, 5/5 workers passing, about 6 tokens/s. Use `scripts/run_local_check.sh manager|red_team` for one role, or `scripts/run_local_team.sh` for the full team (both models, one at a time, one report). The full local team run takes about 2 minutes 24 seconds.
- The second brain is not optional. Read `data/second-brain-brief.md` or run `python3 scripts/build_second_brain.py --brief` before changing the site.
- Before finishing, add any new decision or correction to `data/second-brain-journal.json`, then rebuild the brain.
- Do not say something is built unless it is in the repository or the second brain.

The compact brief is regenerated on every build and is committed. The full searchable brain is `data/second-brain.json`; the human page is `second-brain.html`.

## Page layout
- `index.html` is the short sector directory. It must stay short: no concept board belongs on the home page.
- `weather.html` is the detailed weather board (local weather, forecast, climate, city boards, crypto board and the rest of the old long page). `xieweather.html` is the weather sector hub.
- Every concept has its own page: `xieflight.html`, `xiecamera.html`, `xiecrypto.html`, `xiemarket.html`, `xiescan.html`, `xiesea.html`, `xiespace.html`, `weather-alerts.html`, `agriculture.html`, `xiesports.html`, `xiebrain.html`, `xieresearch.html`, `pricing.html`, `xiedata.html`, `xie-team.html`, `xie-roadmap.html`, `xie-about.html`, `xie-contact.html` and `sectors.html`.
- New pages share `sector.css` and must load `i18n/i18n-v2.js` (except `hazards.html`). Keep the honest status labels: Live, Testing, Building, Planned, Plan, Info.
- Pricing is a plan, not a checkout. The founder £29 one-off and the monthly £29/£49/£129 tiers are separate. The agriculture tier is quoted separately. No card is charged by `pricing.html`.

## Weather refresh and alert camera snapshots
- `.github/workflows/weather-refresh.yml` runs every 5 minutes, the fastest cadence GitHub Actions allows. It takes alert-review camera snapshots first, then refreshes a named city list. The city table itself is 10 rows per page.
- `scripts/refresh_weather_cities.py` writes `data/weather/city-refresh.json` from Open-Meteo for 87 named cities: UK and Ireland in winter, Thailand including Pattaya, China, South America and the main global cities. It is a separate Open-Meteo snapshot, not the ECMWF 0.25° board. It carries a live `now` reading, 15/60-minute rain, a camera check where a network covers the city, and nearby NASA EONET events as context. A city with no forecast is written as `no forecast`; never substitute a number.
- `scripts/camera_alert_snapshot.py` writes `data/camera-alert-snapshots.json` from a rotating sample of 4 cameras per network (London, California, British Columbia) every 5 minutes. It keeps its own `data/camera-alert-history.json` baseline so a camera can be compared with its own recent frames. It records brightness, contrast and edge detail against the camera's own history. A still cannot measure rainfall, wind, temperature or road state.
- `weather.html#city-refresh` shows the city table and the no-info count. `weather-alerts.html#camera-snapshots` shows the camera snapshots and the limits.
- The AI queue has `job-weather-refresh` (check `weather_refresh`) and `job-camera-snapshot` (check `camera_alert_snapshot`). Both run after the existing weather and camera-alert jobs.
## Live hazard feed and mobile alerts
- `hazard-live.js` is the one-minute layer. It reads USGS `all_hour.geojson` and NASA EONET directly in the browser every 60 seconds and fills the `#hazard-live` panel on `hazards.html`. The panel shows M2.5+ earthquakes and open natural events, with the official source link for each row.
- `.github/workflows/hazards-refresh.yml` runs every 5 minutes (GitHub's minimum) and writes `data/hazard-live.json` as the server-side fallback and audit trail. The browser still checks every 60 seconds, so the visible panel is fresher than the committed snapshot.
- The workload is `hazard-live` under the `hazards` concept. The job is `job-hazard-live` (check `hazard_live`). It is a feed reader, not a warning service; every row names the official agency.
- Mobile alerts are planned as browser notifications through the service worker, not a native app. The public alert view is free; commercial and enterprise use needs the paid tier. The push relay is not enabled yet, and the page says so.
- The first high-risk wave is in `scripts/refresh_weather_cities.py` (129 cities, 50 flagged `focus: high`): El Niño and flood belts in Peru, Ecuador, Brazil, Bolivia, the Philippines, Indonesia, Bangladesh, India, Pakistan, Mozambique, Kenya, Ethiopia and Australia; Atlantic/Gulf/Caribbean cities; and UK/Ireland winter cities. `hazards.html#high-risk-focus` names the groups, and the city table opens on a `High risk` tab. The script is `weather-refresh-v2.js` because this host caches static files by path.
- Camera coverage is honest: London TfL, California Caltrans and British Columbia DriveBC are wired. Manila, Dhaka, Lima and Jakarta have city rows but no keyless camera image API wired yet; the page says camera gap rather than inventing one.
- Alert-review snapshots carry a `cue`: warm orange patch (possible fire/sunset/lights) or grey low-contrast frame (possible smoke/fog/haze). Neither is a fire confirmation; `weather-alerts.html` shows the cue.
- Wildfire sources: NASA EONET lists satellite-detected wildfires; NASA FIRMS shows thermal anomalies but its API needs a free `MAP_KEY`; NASA Worldview shows smoke plumes. The ISS block is live position only, not a hazard sensor. The wildfire panel states all of this.
- Smoke watch is a separate page: `hazards-smoke.html` + `smoke-watch.js` + `scripts/smoke_watch.py`, linked from `hazards.html#wildfire-cues`. It samples a fixed 4 cameras per network every 5 minutes (inside `weather-refresh.yml`) and says "possible smoke" only when two consecutive frames are flatter and less colourful than that camera's own daylight normal. Monochrome cameras need a much larger edge drop, because they have no colour to lose. It is not AI and not fire confirmation; a NASA EONET wildfire within 750 km is shown as context only. No alert is sent.
- Smoke live pipeline is `hazards-smoke-live.html` + `smoke-live.js` + `scripts/smoke_live_worker.py`, linked from both smoke pages. A persistent host runs the worker every 60 s and writes `data/smoke-live.json`; GitHub Actions cannot go below 5 minutes. The worker is started here with `nohup python3 scripts/smoke_live_worker.py --interval 60` and PID in `/tmp/smoke-live-worker.pid`. The page reports a stale heartbeat as "worker not connected" instead of pretending to be live.
- The model gate is `data/smoke-model.json` + `scripts/smoke_model.py`: it refuses to publish a score unless the card says `validated` **and** the camera validation has at least 100 labelled frames and a measured false-positive rate. Do not fake a trained model. A score is never a fire confirmation.
- A MobileNetV3-small candidate is trained by `scripts/train_smoke_model.py` on the DeepQuestAI fire/smoke/neutral dataset (2,700 images, 300 held-out), then fine-tuned by `scripts/finetune_smoke_model.py` on 60 reviewed clear TfL frames as hard negatives. Current card: dataset recall 0.94, neutral FPR 0.03; held-out TfL FPR 0.0 on 43 disjoint clear frames. Weights are `data/smoke-model.pt` (6 MB). It is still **not validated on the highway cameras** because there are zero smoke camera frames, so camera recall is not measured. The worker publishes no score. Do not enable scores from the dataset test or the clear-frame FPR alone. Dataset licence is not stated; retrain on licensed geolocated frames before production.
- Camera validation labels are `data/smoke-camera-labels.json` (120 TfL cameras reviewed from a contact sheet; 103 clear, 17 unavailable placeholders). The gate needs at least 100 clear frames, 20 smoke frames, FPR <= 5% and recall >= 70%.
- Worker dependencies: `requirements-smoke-worker.txt` (pillow, torch, torchvision). The worker loads the model lazily; the site tests do not need torch.
- The official gate is `data/official-fire-confirmations.json`: only a named agency plus public URL can mark a fire confirmed. Camera cues, model scores and NASA thermal dots cannot.
- UK winter warnings use the Met Office feed; worldwide events use NASA EONET and GDACS, and earthquakes use USGS. The sources are named where they are used.


## XieSpace
- `space.html` is the working board; `xiespace.html` is the sector hub.
- `capture_space_extra.py` refreshes comets, fireballs, orbital debris and the ISS. `capture_space_core.py` refreshes close asteroids, aurora, space weather and deep-sky releases. `capture_space_candidates.py` watches the MPC NEO Confirmation Page.
- The five-minute `Flight refresh` workflow runs all three space captures and commits `data/comets.json`, `data/fireballs.json`, `data/debris.json`, `data/iss.json`, `data/asteroids.json`, `data/aurora.json`, `data/space-weather.json`, `data/deep-sky.json` and `data/space-candidates.json`. The separate `Refresh space data` workflow is a fallback on the same five-minute cadence.
- The candidate panel reports public MPC candidates and flags objects new to this record. It is **not** a XieCast discovery. Do not claim that XieCast finds asteroids from raw telescope images.
- The space job list has two checks: `space` (freshness and page) and `space_candidates` (public candidate file and no-discovery wording).

## Translation
- Every page except `hazards.html` loads `i18n/i18n-v2.js`. Hazards uses its native `i18n/hazards.json` dictionary.
- This host caches static files by path and ignores query strings. To change the language layer, copy it to the next version (`i18n-v3.js`), update every page, and leave the old file in place.
- Never force `xie.lang` to English on load. A language in `?lang=` must win over saved storage.
- Run `python3 scripts/check_translation.py` after any page or language change. The `Translation guard` workflow runs it on every push and daily.

## XieFlight
- `data/flights-uk.json` is built by `scripts/build_flights_uk.py` from six ADS-B receiver points. The `Flight refresh` workflow runs every fifteen minutes and commits the snapshot.
- Route details use the `adsbdb.com` callsign database. Arrival and departure times are estimates from the aircraft's current position and ground speed, not an airline timetable.
- The board shows visible ADS-B contacts only; it is not a complete list of every aircraft over the UK and Ireland.
- `scripts/detect_flight_disruptions.py` compares snapshots and writes `data/flight-alerts.json`. It is evidence, not an official delay or cancellation.
- The paid alert product, official schedule/status feeds and SMS/payment path are specified in `docs/FLIGHT_DISRUPTION_ALERTS.md` and tracked in GitHub issue #3. Do not claim live delivery or cancellation confirmation before those exist.
- `scripts/airport_watch.py` reads official airport boards every fifteen minutes: Heathrow JSON API, Gatwick live-flights feed, Luton HTML, Dublin JSON API, the Southampton/Aberdeen Umbraco JSON API, the Manchester/Stansted/East Midlands MAG GraphQL API, Bristol HTML, and the Liverpool/Shannon KMP JSON API. It records the first time a flight becomes delayed or cancelled. `docs/AIRPORT_SOURCES.md` lists connected airports and the next candidates.
- `scripts/predict_flight_delays.py` flags a departure when its aircraft is still on the ground after the official scheduled time.
- `scripts/compare_flight_times.py` measures our first-seen time against the airport's first-seen time. `flight-timings.html` shows the difference.
- `scripts/verify_flight_alerts.py` matches every possible ADS-B disruption to the connected official airport board and writes `data/flight-verifications.json`. An ADS-B alert stays unverified until the board names it; a cancellation claim needs the official cancelled status and source URL. `flight-alerts.html` shows the evidence and the official check side by side.
- `scripts/build_flight_eta.py` writes `data/flight-eta-list.json` for every airborne contact with a known route. It caches `adsbdb.com` routes in `data/route-cache.json`. ETAs are straight-line at current ground speed. If the aircraft is far from the looked-up route, it sets `route_suspect` and shows no ETA. `flight-eta.html` renders the list.
- `scripts/forecast_flight_delays.py` writes `data/flight-forecast.json`. It scores upcoming departures using airline/airport/route delay rates, a decaying cascade from earlier delayed flights, time of day and live aircraft state. `flight-forecast.html` renders it. This is a transparent risk estimate, not an official prediction.
- The `Flight refresh` workflow runs the official check after `airport_watch.py`, so `data/flight-verifications.json` is refreshed every fifteen minutes.
- `scripts/build_second_brain.py` indexes facts, pages, sources, tools, notes and AI-test lessons into `data/second-brain.json`; `second-brain.html` searches it. The AI test workflow rebuilds it after every run.
- `data/second-brain-journal.json` is hand-written owner context (not generated). It records today's worldwide-hazard/camera/threshold correction, the missing-airport list, and the decision to run three test lanes now and grow to six later.
- `ai-tests.html` shows automatic refresh health from the `generated_utc` stamps in the flight, camera and space files, so a stalled schedule is visible without opening Actions.
- `scripts/ai_test_team.py` runs the shared test lanes: Reader (pages and local assets), Consistency (flight, airport, camera and sky JSON) and Learner (new/known/fixed issues against `data/ai-test-memory.json`). It writes `data/ai-test-report.json`; `ai-tests.html` shows the result. `.github/workflows/ai-test.yml` runs it after every successful `Flight refresh` (about every fifteen minutes), with a 30-minute schedule as a fallback. `Flight refresh` dispatches `AI test team` at the end, and `AI test team` dispatches the next `Flight refresh`. `AI test team` also listens for a completed `Flight refresh` as a fallback, so a temporary GitHub dispatch error cannot stop the loop. That two-way hand-off, with a short hold in the AI job, keeps a five-minute cadence even when GitHub's own cron is late. It writes `data/ai-workforce-history.json` so the page can show the model runs over time.
- `data/ai-concepts.json` holds a separate workload list for every concept: XieFlight, XieCamera, XieScan, XieSea, XieSpace, Hazards, Second brain, XieCrypto, XieMarket, XieWeather, Weather alerts, Agriculture, XieSports, XieBrain, XieResearch, Pricing, Data register, AI team and the site guide. Active workloads have an owner; queued and planned workloads are visible but not run.
- `data/ai-workforce.json` is the shared agent pool: Camera Watch, XieFlight Reader and XieFlight Consistency. Agents can switch workloads with `python3 scripts/ai_workforce.py --assign AGENT CONCEPT/WORKLOAD`; `--auto` balances active unowned work; `--list` shows the board.
- `data/ai-schedule.json` is the ordered job list. It now covers 22 concepts and 31 jobs, from flight and cameras through crypto, weather, agriculture, sports, brain, research, pricing, data, the guide and XieSpace. `scripts/ai_workforce.py` runs the list; after each job it looks at the next pending job and runs it. A job with check `none` waits for a human. Planned concepts run readiness checks, not live product claims.
- `scripts/ai_workforce.py` runs each active workload and writes `data/ai-workforce-report.json`, grouped by concept, by agent and by schedule job. The supervisor approves deploys and passenger alerts; the target is tier 3 at 99.9% reliability, not a current claim.
- `scripts/build_airport_traffic.py` groups the official boards with the airborne route list and the ground contacts. It writes `data/airport-traffic.json`; `flight-airports.html` shows board counts, inbound/outbound sky traffic and aircraft on the ground.
- `airport_watch.py` attaches `registration` and `aircraft_type` when the callsign is visible in `data/flights-uk.json`. The forecast shows an exact tail only when ADS-B sees it; otherwise it shows the airline fleet prefix (for example G-EZ/G-UZ for easyJet), never a guessed registration.
- Competitor scan: `docs/FLIGHT_ALERT_COMPETITORS.md`. The consumer alert market is crowded; the measurable differentiator is UK regional lead time with transparent evidence.


## 3D globe (2026-12-15)
- `weather.html` uses MapLibre GL JS 5.15 with `map.setProjection({type:"globe"})`; the old
  2D canvas globe is gone. The live script is `weather-globe-v18.js` with
  `weather-globe-extra-v6.js` and `weather-globe-i18n-v3.js` (rename the script when shipping a
  change on hosts that cache by path).
- Layers: day/night terminator, sun marker, flood/rain alerts, GloFAS river watch, USGS
  M2.5+ earthquakes, NASA EONET storms/fires, Open-Meteo city temperatures, rain-now,
  and the ISS. `data/flood-watch.json` is the flood feed; it is refreshed every 15 minutes.
- The globe reads public feeds directly in the browser. If a feed fails, the status line
  says so; a blank layer is not a claim that nothing is happening.
- `scripts/autosave.sh` commits and pushes immediately on start, then within about thirty seconds of any working-tree change. It
  includes untracked files, so a new page is protected before the next timer tick. It is a local
  safety net, not a replacement for the GitHub Actions data workflows. Never leave work only in
  `/tmp`: this host has already lost an uncommitted `/tmp` tree once.

## 3D globe basics (2026-12-15)
- The globe is `weather-globe-v18.js` plus `weather-globe-extra-v6.js` and `weather-globe-i18n-v3.js`. The dictionary carries the same 13 languages as the weather page: English, Thai, Chinese, Russian, Arabic, Hindi, Japanese, Spanish, French, German, Portuguese, Italian and Turkish.
- City lights are warm markers on the 129 named cities, lit only on the night side from the same solar terminator. The `lights` toggle controls them. This is not a satellite night-lights image.
- The globe reads `data/power/outages.json` and draws red rings for unplanned outages and amber rings for planned outages. A confirmed outage within 30 km turns that city's light off. The `power` toggle controls the rings. Never infer a cut from carbon intensity or weather.
- The globe search box reads `data/weather/mini.json` (10,193 GeoNames places). Choosing a result flies the globe to that place at zoom 6.2. Drag turns the globe; scroll or pinch zooms; the navigation control also tilts and resets.
- The page may use Google Translate for prose, but the globe controls use the built-in dictionary. Do not let Google translate the globe panel: the section is marked `notranslate`.
- Ten basics are now in the extra module: official warning polygons (NOAA NWS), flood/river gauges, GDACS cyclone wind areas with a dashed centroid track, air quality, apparent-temperature heat stress, 24-hour rain totals, model wind particles, METAR/buoy stations, population points with warning-area exposure, and tsunami/volcano/aurora. The radar layer and time slider use RainViewer.
- `scripts/refresh_globe_layers.py` writes compact `data/globe/*.json` feeds. `.github/workflows/globe-layers.yml` refreshes them every 15 minutes. Every feed is optional; a failure leaves an empty layer and an error count, never invented data.
- Flood focus must use flood alerts only, not the global river points, or the map zooms to the whole world.

## XiePower live outage feed
- `xiepower.html` + `xiepower.js` read `data/power/outages.json`. It combines UK Power Networks live faults (London, South East and East of England) and ESB Networks PowerCheck (Republic of Ireland).
- `scripts/refresh_power_outages.py` writes the snapshot. `.github/workflows/power-refresh.yml` runs it every five minutes; the page polls the committed file every 60 seconds.
- Coverage is honest and limited: two utility feeds, not a global outage map. Planned outages are marked separately. ESB only publishes outages above ten properties.
- If the page or feed disappears, recover the exact files from the conversation event history and commit them before doing anything else. Do not rebuild from memory when an exact copy exists.

## Weather globe popups (2026-12-15)
- City/town clicks call Open-Meteo live for that point: current temperature, feels-like,
  condition, wind/gust/direction, rain now and 24 h, humidity, UV index, US AQI,
  PM2.5/PM10, cloud, pressure. Cached `city-refresh.json` values are the fallback.
- Flood clicks show the full official warning text, area, severity, source, expiry and
  source link. River-watch points also show model peak, 75th percentile and ratio.
- City popups have Now / 24 hours / 7 days / Cameras tabs. The forecast tabs use
  Open-Meteo hourly temperature, rain (mm), wind (km/h), UV and weather code, and daily
  high/low, rain total, chance, wind max, UV max and weather code.
- Popup CSS is white background with near-black text in `weather.html`; popups are
  capped at 500 px with internal scrolling and shifted upward when the point is in the
  lower half of the globe. City popups refresh every five minutes; flood and power
  popups re-read their feeds every five minutes.
- Camera status comes from `city.camera` in `data/weather/city-refresh.json` (16 cities
  currently). It is a network/frame reading, not a claim that rain is visible.
- `data/city-cameras.json` gives each camera city four stills from its public network
  (TfL, Caltrans, DriveBC). The Cameras tab opens a full-screen viewer. A network still
  is not proof of conditions on that exact street.

## World towns 20k, full popups and night symbols (2026-12-16)
- `weather-globe-v19.js` is the globe script. It loads `data/weather/towns-world.json`
  (20,000 places, compact `fields` + `places` rows), not the four old town shards.
  `weather.html` and `weather-globe.html` both load v19; `v18` is the old live file.
- Every town dot opens the full weather board. Live Open-Meteo is read for the point;
  if it is unavailable the cached daily record is used and the row says
  **Cached forecast**. The big number is today's high in that case, never a live claim.
- Search uses the world list and opens the popup on selection. It covers the 20,000
  largest places only; a village below the cutoff is not in the list.
- `scripts/build_world_towns.py` rebuilds the file from the country shards, the old
  town shards and GeoNames `cities15000`. It dedupes by id/geocoding id/lat-lon and
  batches Open-Meteo under the free 600 cost/min limit. Never invent a value.
- The globe is **fully lit**. `daynight-fill`, `sun-glow` and `sun-core` are hidden
  (`visibility: none`, opacity 0) and the Day / night checkbox is gone.
- Night symbols use `solarPosition` / `solarAltitude` / `isDayAt` at render time.
  `iconKeyFor(key, gust, isDay)` returns `_night` keys; `NIGHT_ICON_KEYS`,
  `condMoon` and `condStars` draw them. Day icons stay normal.
- Save/recovery note: `docs/operations/WORLD_TOWNS_20K_RECOVERY_2026-12-16.md`.
  Owner approved publication on 2026-12-16; the globe-only change is merged to
  `main` from `recover/globe-v19-live`.

## Manager handoff: saved globe work (2026-12-16)
- Originally saved on `recover/world-towns-20k-night-symbols`, PR #4. Owner
  approved publication on 2026-12-16; the globe-only change is merged to `main`.
- Night fix verified: Phoenix (23:22 local) shows a moon and **Clear night**;
  Sydney (17:22 local) shows a day cloud; the globe is fully lit.
- Cached rows fall back to the first daily condition key when the top-level key is
  `unknown`; the builder now does the same.
- Full handoff: `docs/operations/TEAM_MANAGER_HANDOFF_2026-12-16.md`.

## Globe symbol declutter (16 Dec 2026)
- Town symbols are decluttered in `weather-globe-v19.js`. `town-hit` is a transparent circle over every town for clicks; `town-temp` is a colliding text dot; `town-condition` and `city-condition` use collision and population sort keys. Every town stays searchable and its weather data is unchanged.
- Do not restore `icon-allow-overlap: true` or `icon-ignore-placement: true` on town layers. That recreates the London icon pile-up.

## Launch timing (16 Dec 2026)
- Company setup cannot happen before 23 Dec 2026. No paid tier, checkout or payment before the company, legal terms, data rights and Stripe are ready.
- Boxing Day 26 Dec 2026 target: free-first concept launches for crypto, greyhounds and horse racing. Switch on paid tiers only when the gates pass; do not hold the free launch for payment.
- Xie Markets is parked until after the Boxing Day launch, first revenue and a data sufficiency check.
- Keep building, testing and improving; no production paid launch without owner approval.

## Town popups and centered board (16 Dec 2026)
- Every town has a `town-hit` click target. A map click with no rendered feature opens the nearest town within 26 px, so small towns whose icons are decluttered still open the full weather board.
- City and town popups are centered in the map with `.xie-city-popup`; hazard and power popups stay anchored to their feature.
## Xie Hacker Tracker (2026-12-16)
- Page: `hacker-tracker.html` + `hacker-tracker.js` + `hacker-tracker.css`. It is a separate
  page, not a layer on the weather globe. It has a 3D globe block, one spy/mask symbol per
  reported country, a detail popup, and report/group/technique/vulnerability sections.
- The map is the **last 24 hours** only. The **Report archive** tab keeps every report this
  tracker has seen, currently seeded with seven days and capped at 5,000. The archive is not a
  complete history of every cyber attack; say so on the page.
- Data: `data/security/hacker-incidents.json` (GDELT reports, 24-hour map), `data/security/hacker-history.json`
  (retained archive), and `data/security/hacker-reference.json` (MITRE groups/techniques + CISA KEV).
  `scripts/build_hacker_tracker.py` builds the feed; `scripts/build_hacker_reference.py` refreshes
  MITRE, CISA and FIPS country names.
- `.github/workflows/hacker-tracker.yml` runs hourly with `--files 96` (24 hours) and commits the
  archive. `.github/workflows/hacker-reference.yml` runs weekly and also rebuilds with 96 files.
  The page polls the incident feed every 60 seconds; GDELT itself updates every 15 minutes.
- The weather globe has a real **Hacker tracker** layer. It is a tick box in the Layers panel
  (after Power outages), checked by default and kept on until the visitor switches it off.
  The choice persists in `localStorage` key `xie.globe.hackers` (`1` on, `0` off). The layer
  draws a spy/incognito symbol and count per reported country, with a popup of headlines and
  source links. It is not a link in the options.
- The main weather header and the index page also carry a **Hacker tracker** button to the
  separate page. The full page remains `hacker-tracker.html`.
- Legal boundary: GDELT is free for commercial use with attribution; MITRE ATT&CK is CC BY 4.0;
  CISA KEV is public domain. `ransomware.live` is **not** used because its disclaimer prohibits
  commercial reuse without permission. No dark-web links. The rough location is the country/place
  named in the report, not the attacker's location. News reports are unverified.
- Recovered onto `recover/world-towns-20k-night-symbols` from `feature/hacker-tracker`; PR #6
  remains open. Do not merge either branch to `main` or publish without owner approval.

## Wildfire localisation and watch areas (2026-12-16)
- `scripts/enrich_fire_locations.py` adds `nearest_place`, `nearest_region`,
  `nearest_country`, `nearest_lat`/`nearest_lon`, `distance_km` and
  `location_scope` to `data/globe/wildfires.json` and
  `data/globe/fire-hotspots.json`, using `data/weather/mini.json` (GeoNames).
  Both refresh workflows run it after the build.
- GDACS publishes its wildfire point as `[lat, lon]`, the reverse of GeoJSON.
  The enrichment writes a `center` `[lon, lat]`; the wildfire page and the
  globe use that. Never read the raw GDACS geometry as `[lon, lat]`.
- `scripts/build_place_index.py` builds `data/weather/mini.json` from GeoNames
  `cities5000` (70,244 places), plus `data/weather/place-counties.json` and
  `data/weather/counties.json` (23,527 selectable county, district or province
  names; admin-2 where published, admin-1 as a labelled fallback). This is why
  smaller towns such as Lom Sak, Phetchabun, Thailand are searchable. All
  GeoNames data is CC BY 4.0.
- `scripts/enrich_fire_locations.py` adds `nearest_county`,
  `nearest_county_country` and `nearest_county_level` only when the nearest
  named place is within 25 km; a remote fire has no county. The page matches
  a province watch on `nearest_region`, a district watch on `nearest_county`.
- The 25 km cap is deliberate. A fire 92 km away is not a local alert. Town
  or city is the alert unit; the county or province is the grouping label.
- `hazards-wildfires.html` shows nearest place, county and distance, a 200-row
  satellite-hotspot table, and a county watch. Alerts only fire for rows whose
  county matches the chosen county; with no county, no alerts.
- The county is the admin-2 name of the nearest named place, not a boundary
  polygon. A true boundary needs an admin-2 polygon dataset, which the repo
  does not have. The page says so.

## Rain watch and South America (2026-12-16)
- `scripts/build_rain_watch.py` checks 102 towns across South America, Thailand
  (including Lom Sak and Phetchabun), the Philippines, Indonesia, Africa,
  Central America, the UK and Ireland, and other flood belts. It uses the
  Open-Meteo multi-location forecast (CC BY 4.0) and fixed thresholds:
  watch at 24 h >= 50 mm, 3 h >= 30 mm or 1 h >= 15 mm; alert at 24 h >= 100 mm,
  3 h >= 60 mm or 1 h >= 30 mm. The 3 h and 1 h maxima cover the next 48 hours.
- `data/globe/rain-watch.json` holds the points. `hazards-flood-watch.html`
  shows them in a third table with the county or province. The globe draws
  them as `rain-point` circles inside the existing `flood` layer group, so the
  Flood & rain toggle shows them.
- `.github/workflows/rain-watch.yml` refreshes it every three hours.
- This is a rain watch, not a flood or landslide prediction. Fixed thresholds
  are not local climatology. South America's official national feeds are
  `manual` in `data/flood-watch.json`; this is the automatic fallback, and the
  page says so. A blank table is not a claim that no flood exists.

## Radar symbols and label contrast (2026-12-16)
- `weather-globe-extra-v8.js` samples the RainViewer radar on a 15 km grid at
  zoom 5.2 and closer, caps the result at 220 symbols and thins them to at
  least 26 screen pixels apart. It refreshes the radar frame and the symbols
  every 60 seconds; the other globe feeds stay on the five-minute cycle.
- Radar symbols are small cloud icons: blue rain for light, yellow for
  moderate, red for heavy, pale blue for snow and violet for ice. They sit
  below earthquakes, fires and city labels, so they do not cover the hazard
  symbols. The Radar toggle controls the raster only; a separate Weather
  symbols toggle, on by default, controls the 15 km symbols, so they show
  whether the radar raster is on or not.
- The symbol type uses the nearest city or town condition and temperature:
  freezing conditions or ice give the ice icon, snow or 1 °C or below gives
  the snow icon. Radar gives the location; the city data gives the type.
- `weather-globe-v20.js` changes city and town names to black text with a
  white halo (10.5 px cities, 9–12 px towns) so they stand out.
- `weather.html` loads `weather-globe-v20.js` and `weather-globe-extra-v8.js`.
  Keep the old v19/v6/v7 files in place for cache safety; rename again on the
  next change.
- The radar symbols are a visual guide, not a rainfall measurement. They are
  sampled from the radar tile colours, not from a rain gauge.

## Racing prediction ledger (2026-12-16)
- `sportsignal/scripts/build_racing_predictions.py` builds
  `data/sports/racing-predictions.json` from `gri-cards.json` and
  `gri-form.json`. Method `recent_sp_form_baseline_v0`: 65% most recent
  starting price, 35% last-five finishing positions. No pedigree, trap,
  going or today's market. It is a baseline, not the validated GBGB model.
- 44 races and 264 runners were issued at 2026-12-16T11:39Z; 14 past races
  were excluded; one race with no price and no form has no top pick.
- `sportsignal/scripts/score_racing_predictions.py` settles only a race
  with exactly one published first-place runner, skips dead heats, and
  writes `data/sports/racing-prediction-scorecard.json`.
- `uk-ireland-v2.js` shows the Model % column on the Irish cards;
  `uk-ireland.html` loads v2. The page says the column is a baseline.
- Horse win percentages are not available: there is no runner-level horse
  card, UK/Ireland runner data is on rights hold, the French PMU fetch was
  not run, and the horse model predicts speed, not winners.
- The builder preserves every issued race and stamps `issued_utc`; a later
  morning run cannot rewrite the pick. The scorer reads the current results
  file plus every dated `results-archive/*.json`, writes `result`/`won` back
  into the ledger, and accumulates the scorecard.
- The four sports AI jobs remain pending. The three-model racing panel is
  not run and must not generate production win probabilities.

## Product gate and Lemon Squeezy (17 Dec 2026)
- `i18n/markets.json` is now per product, not one country list: `products.membership`,
  `.hazards`, `.weather`, `.flights`, `.racing`, each with `paid`, `vat_pending` and `hold` code
  lists. A page names its product with `<body data-product="...">`; the default is `membership`.
- `vat_pending` means lawful but sales tax is due from the first sale. Those countries open
  automatically when `merchant_of_record.live` is true. Do not flip it before checkout works.
- The free tier is worldwide in every product. `free_worldwide` records that and nothing gates it.
- Lemon Squeezy is the merchant of record. `data/lemonsqueezy.json` holds the checkout URL per
  product; `lemonsqueezy.js` enables a `[data-checkout-product]` button only when the gate says
  paid, the config says live and a URL exists. Otherwise the button stays inert.
- The founder crest is a keepsake page, not a minted token. Do not sell it as an NFT: Lemon
  Squeezy's terms do not allow NFT sales, and the £29 is a membership, not a cryptoasset.
