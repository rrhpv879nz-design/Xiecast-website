#!/usr/bin/env python3
"""Build the compact place index and the county map from GeoNames.

Sources, all CC BY 4.0:
  cities5000.zip        places with population 5,000 or more, plus capitals
  admin1CodesASCII.txt  region names
  countryInfo.txt       country names
  admin2Codes.txt       county and district names

Outputs:
  data/weather/mini.json            compact [id,name,region,country,cc,lat,lon,pop,cc2]
  data/weather/place-counties.json  place id -> county, used by the fire enrichment
  data/weather/counties.json        unique county list, used by the county picker

The place list is deliberately wider than the old 10,193-place cities15000 list.
It includes smaller towns such as Lom Sak in Phetchabun, Thailand, so a visitor
can search for a home town rather than the nearest large city.
"""
from __future__ import annotations

import argparse
import datetime
import json
import urllib.request
import zipfile
from pathlib import Path

BASE = "https://download.geonames.org/export/dump/"
SOURCES = {
    "cities5000.zip": BASE + "cities5000.zip",
    "admin1CodesASCII.txt": BASE + "admin1CodesASCII.txt",
    "countryInfo.txt": BASE + "countryInfo.txt",
    "admin2Codes.txt": BASE + "admin2Codes.txt",
}


def ensure(cache: Path, name: str) -> Path:
    path = cache / name
    if not path.exists():
        print(f"downloading {SOURCES[name]}")
        urllib.request.urlretrieve(SOURCES[name], path)
    return path


def read_tsv(path: Path) -> list[list[str]]:
    rows = []
    with path.open(encoding="utf-8") as handle:
        for line in handle:
            if line.startswith("#"):
                continue
            rows.append(line.rstrip("\n").split("\t"))
    return rows


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--site", default=".")
    parser.add_argument("--cache", default="/tmp/geonames-cache")
    args = parser.parse_args()

    site = Path(args.site).resolve()
    out = site / "data" / "weather"
    out.mkdir(parents=True, exist_ok=True)
    cache = Path(args.cache)
    cache.mkdir(parents=True, exist_ok=True)

    cities_zip = ensure(cache, "cities5000.zip")
    with zipfile.ZipFile(cities_zip) as archive:
        archive.extractall(cache)
    cities_txt = cache / "cities5000.txt"
    admin1_txt = ensure(cache, "admin1CodesASCII.txt")
    country_txt = ensure(cache, "countryInfo.txt")
    admin2_txt = ensure(cache, "admin2Codes.txt")

    countries = {row[0]: row[4] for row in read_tsv(country_txt) if len(row) > 4}
    admin1 = {row[0]: row[1] for row in read_tsv(admin1_txt) if len(row) >= 2}
    admin2 = {row[0]: row[1] for row in read_tsv(admin2_txt) if len(row) >= 2}

    places: list[list[object]] = []
    codes: dict[str, tuple[str, str, str]] = {}
    for row in read_tsv(cities_txt):
        if len(row) < 15:
            continue
        try:
            lat, lon, pop = float(row[4]), float(row[5]), int(row[14] or 0)
        except ValueError:
            continue
        cc, a1, a2 = row[8], row[10], row[11]
        pid = f"g{row[0]}"
        codes[pid] = (cc, a1, a2)
        places.append([pid, row[1], admin1.get(f"{cc}.{a1}", ""), countries.get(cc, ""),
                       cc, lat, lon, pop, row[9] or cc])
    places.sort(key=lambda item: (-int(item[7]), str(item[1])))

    now = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    mini = {
        "run_id": now,
        "source": "GeoNames cities5000 + admin1CodesASCII + countryInfo (CC BY 4.0)",
        "count": len(places),
        "places": places,
    }
    (out / "mini.json").write_text(json.dumps(mini, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    place_county = {}
    counties = set()
    for place in places:
        cc, a1, a2 = codes.get(place[0], ("", "", ""))
        county = admin2.get(f"{cc}.{a1}.{a2}")
        level = "admin2"
        if not county:
            county = admin1.get(f"{cc}.{a1}")
            level = "admin1"
        if county:
            place_county[place[0]] = {"county": county, "country": place[3], "cc": place[4], "level": level}
            counties.add((county, place[3], place[4], level))
        region = admin1.get(f"{cc}.{a1}")
        if region and region != county:
            counties.add((region, place[3], place[4], "admin1"))
    payload = {
        "generated_utc": now,
        "source": "GeoNames cities5000 + admin2Codes (CC BY 4.0)",
        "places": place_county,
    }
    (out / "place-counties.json").write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    county_payload = {
        "generated_utc": now,
        "source": "GeoNames cities5000 + admin2Codes (CC BY 4.0)",
        "note": "admin-2 county or district name for each named place. Not a boundary polygon.",
        "counties": [list(item) for item in sorted(counties)],
    }
    (out / "counties.json").write_text(json.dumps(county_payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"places {len(places)}; with county {len(place_county)}; counties {len(counties)}")


if __name__ == "__main__":
    main()
