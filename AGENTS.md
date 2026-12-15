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
- The paid alert product, official schedule/status feeds and SMS/payment path are specified in `docs/FLIGHT_DISRUPTION_ALERTS.md` and tracked in the GitHub issue. Do not claim live delivery or cancellation confirmation before those exist.
