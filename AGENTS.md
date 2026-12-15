# XieCast website — working notes

## Translation
- Every page except `hazards.html` loads `i18n/i18n-v2.js`. Hazards uses its native `i18n/hazards.json` dictionary.
- This host caches static files by path and ignores query strings. To change the language layer, copy it to the next version (`i18n-v3.js`), update every page, and leave the old file in place.
- Never force `xie.lang` to English on load. A language in `?lang=` must win over saved storage.
- Run `python3 scripts/check_translation.py` after any page or language change. The `Translation guard` workflow runs it on every push and daily.
