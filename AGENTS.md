# XieCast website — working notes

## Translation
- Every page except `hazards.html` loads `i18n/i18n-v2.js`. Hazards uses its native `i18n/hazards.json` dictionary.
- This host caches static files by path and ignores query strings. To change the language layer, copy it to the next version (`i18n-v3.js`), update every page, and leave the old file in place.
- Never force `xie.lang` to English on load. A language in `?lang=` must win over saved storage.
- Run `python3 scripts/check_translation.py` after any page or language change. The `Translation guard` workflow runs it on every push and daily.

## XieFlight
- `data/flights-uk.json` is built by `scripts/build_flights_uk.py` from six ADS-B receiver points. The `Flight refresh` workflow runs every five minutes and commits the snapshot.
- Route details use the `adsbdb.com` callsign database. Arrival and departure times are estimates from the aircraft's current position and ground speed, not an airline timetable.
- The board shows visible ADS-B contacts only; it is not a complete list of every aircraft over the UK and Ireland.
- `scripts/detect_flight_disruptions.py` compares snapshots and writes `data/flight-alerts.json`. It is evidence, not an official delay or cancellation.
- The paid alert product, official schedule/status feeds and SMS/payment path are specified in `docs/FLIGHT_DISRUPTION_ALERTS.md` and tracked in GitHub issue #3. Do not claim live delivery or cancellation confirmation before those exist.
- `scripts/airport_watch.py` reads official airport boards every five minutes: Heathrow JSON API, Gatwick live-flights feed, Luton HTML, Dublin JSON API, the Southampton/Aberdeen Umbraco JSON API, the Manchester/Stansted/East Midlands MAG GraphQL API, Bristol HTML, and the Liverpool/Shannon KMP JSON API. It records the first time a flight becomes delayed or cancelled. `docs/AIRPORT_SOURCES.md` lists connected airports and the next candidates.
- `scripts/predict_flight_delays.py` flags a departure when its aircraft is still on the ground after the official scheduled time.
- `scripts/compare_flight_times.py` measures our first-seen time against the airport's first-seen time. `flight-timings.html` shows the difference.
- `scripts/build_flight_eta.py` writes `data/flight-eta-list.json` for every airborne contact with a known route. It caches `adsbdb.com` routes in `data/route-cache.json`. ETAs are straight-line at current ground speed. If the aircraft is far from the looked-up route, it sets `route_suspect` and shows no ETA. `flight-eta.html` renders the list.
- `scripts/forecast_flight_delays.py` writes `data/flight-forecast.json`. It scores upcoming departures using airline/airport/route delay rates, a decaying cascade from earlier delayed flights, time of day and live aircraft state. `flight-forecast.html` renders it. This is a transparent risk estimate, not an official prediction.
- `scripts/build_second_brain.py` indexes facts, pages, sources, tools, notes and AI-test lessons into `data/second-brain.json`; `second-brain.html` searches it. The AI test workflow rebuilds it after every run.
- `data/second-brain-journal.json` is hand-written owner context (not generated). It records today's worldwide-hazard/camera/threshold correction, the missing-airport list, and the decision to run three test lanes now and grow to six later.
- `scripts/ai_test_team.py` runs three active test lanes: Reader (pages and local assets), Consistency (flight, airport and sky JSON) and Learner (new/known/fixed issues against `data/ai-test-memory.json`). It writes `data/ai-test-report.json`; `ai-tests.html` shows the result. `.github/workflows/ai-test.yml` runs it every 30 minutes. The six-agent plan (Reader, Consistency, Learner, Verifier, Writer, Auditor) lives in `data/second-brain.json`; only the first three are active.
- `scripts/build_airport_traffic.py` groups the official boards with the airborne route list and the ground contacts. It writes `data/airport-traffic.json`; `flight-airports.html` shows board counts, inbound/outbound sky traffic and aircraft on the ground.
- `airport_watch.py` attaches `registration` and `aircraft_type` when the callsign is visible in `data/flights-uk.json`. The forecast shows an exact tail only when ADS-B sees it; otherwise it shows the airline fleet prefix (for example G-EZ/G-UZ for easyJet), never a guessed registration.
- Competitor scan: `docs/FLIGHT_ALERT_COMPETITORS.md`. The consumer alert market is crowded; the measurable differentiator is UK regional lead time with transparent evidence.
