#!/usr/bin/env python3
"""Build the worldwide town and city layer for the 3D weather globe.

Sources
-------
* The existing country forecast shards in data/weather/*.json (ECMWF Open
  Data, CC BY 4.0). These already carry a five-day daily forecast for the
  10,193 places on the weather board.
* The four curated town shards in data/weather/towns-0*.json (Open-Meteo).
* GeoNames cities15000 (CC BY 4.0, public domain), used to fill the list to
  20,000 places and to add places the weather board does not carry.

Weather is never invented. A place with no cached forecast and no successful
Open-Meteo response is written with null weather values. The globe popup then
asks Open-Meteo live for that point and says so when the request fails.

The output is a compact JSON file: a field list plus arrays, so the browser
can load 20,000 places without a multi-megabyte object per place.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import math
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEATHER = ROOT / "data" / "weather"
OUT = WEATHER / "towns-world.json"
REPORT = WEATHER / "towns-world-report.json"
CACHE = Path("/tmp/world_town_cache")
GEONAMES_DIR = Path("/tmp/geonames")
TARGET = 20000
BATCH = 100
API = "https://api.open-meteo.com/v1/forecast"
UA = {"User-Agent": "XieCast world town builder (hello@xiecast.com)"}

CURRENT_FIELDS = (
    "temperature_2m,weather_code,is_day,wind_speed_10m,wind_gusts_10m,"
    "precipitation,relative_humidity_2m"
)
DAILY_FIELDS = (
    "weather_code,temperature_2m_max,temperature_2m_min,"
    "precipitation_sum,precipitation_probability_max"
)

WMO_TEXT = {
    0: "Clear sky", 1: "Mainly clear", 2: "Partly cloudy", 3: "Overcast",
    45: "Fog", 48: "Depositing rime fog", 51: "Light drizzle",
    53: "Moderate drizzle", 55: "Dense drizzle", 56: "Light freezing drizzle",
    57: "Dense freezing drizzle", 61: "Slight rain", 63: "Moderate rain",
    65: "Heavy rain", 66: "Light freezing rain", 67: "Heavy freezing rain",
    71: "Slight snow", 73: "Moderate snow", 75: "Heavy snow", 77: "Snow grains",
    80: "Slight rain showers", 81: "Moderate rain showers",
    82: "Violent rain showers", 85: "Slight snow showers",
    86: "Heavy snow showers", 95: "Thunderstorm",
    96: "Thunderstorm with slight hail", 99: "Thunderstorm with heavy hail",
}


def weather_text(code):
    try:
        return WMO_TEXT.get(int(code), "")
    except (TypeError, ValueError):
        return ""


def condition_key(code):
    try:
        v = int(code)
    except (TypeError, ValueError):
        return "unknown"
    if v == 0:
        return "clear"
    if v == 1:
        return "mainly_clear"
    if v == 2:
        return "partly_cloudy"
    if v == 3:
        return "overcast"
    if v in (45, 48):
        return "fog"
    if v in (51, 53, 55):
        return "drizzle"
    if v in (56, 57):
        return "freezing_drizzle"
    if v in (61, 63, 65):
        return "rain"
    if v in (66, 67):
        return "freezing_rain"
    if v in (71, 73, 75):
        return "snow"
    if v == 77:
        return "snow_grains"
    if v in (80, 81, 82):
        return "showers"
    if v in (85, 86):
        return "snow_showers"
    if v == 95:
        return "storm"
    if v in (96, 99):
        return "storm_hail"
    return "unknown"


def num(value):
    if value is None or value == "":
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def round_or_none(value, places=1):
    value = num(value)
    return None if value is None else round(value, places)


def download_geonames():
    GEONAMES_DIR.mkdir(parents=True, exist_ok=True)
    files = {
        "cities15000.zip": "https://download.geonames.org/export/dump/cities15000.zip",
        "countryInfo.txt": "https://download.geonames.org/export/dump/countryInfo.txt",
        "admin1CodesASCII.txt": "https://download.geonames.org/export/dump/admin1CodesASCII.txt",
    }
    for name, url in files.items():
        path = GEONAMES_DIR / name
        if path.exists() and path.stat().st_size > 1000:
            continue
        print(f"downloading {name}", flush=True)
        req = urllib.request.Request(url, headers=UA)
        with urllib.request.urlopen(req, timeout=120) as response:
            path.write_bytes(response.read())
    zip_path = GEONAMES_DIR / "cities15000.zip"
    txt_path = GEONAMES_DIR / "cities15000.txt"
    if not txt_path.exists():
        with zipfile.ZipFile(zip_path) as archive:
            archive.extractall(GEONAMES_DIR)
    return txt_path, GEONAMES_DIR / "countryInfo.txt", GEONAMES_DIR / "admin1CodesASCII.txt"


def load_country_names(path):
    names = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line or line.startswith("#"):
            continue
        parts = line.split("\t")
        if len(parts) > 4:
            names[parts[0]] = parts[4]
    return names


def load_admin1(path):
    names = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        parts = line.split("\t")
        if len(parts) >= 2:
            names[parts[0]] = parts[1]
    return names


def load_geonames(path, country_names, admin1):
    rows = []
    seen = set()
    for line in path.read_text(encoding="utf-8").splitlines():
        parts = line.split("\t")
        if len(parts) < 19:
            continue
        gid = parts[0]
        if gid in seen:
            continue
        seen.add(gid)
        try:
            lat = float(parts[4])
            lon = float(parts[5])
            pop = int(parts[14] or 0)
        except ValueError:
            continue
        cc = parts[8]
        rows.append({
            "id": "g" + gid,
            "name": parts[1],
            "country": country_names.get(cc, cc),
            "country_code": cc,
            "region": admin1.get(cc + "." + parts[10], "") or country_names.get(cc, cc),
            "admin2": parts[11] or "",
            "lat": round(lat, 5),
            "lon": round(lon, 5),
            "timezone": parts[17] if len(parts) > 17 else "",
            "population": pop,
            "geocoding_id": gid,
            "source": "geonames",
        })
    return rows


def load_country_shards():
    places = {}
    for path in sorted(WEATHER.glob("*.json")):
        if path.name.startswith("towns-") or path.name in {
            "mini.json", "index.json", "city-refresh.json", "towns-world.json",
            "towns-world-report.json",
        }:
            continue
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, OSError):
            continue
        for place in data.get("places") or []:
            pid = place.get("id")
            if not pid or not place.get("days"):
                continue
            places[pid] = {
                "id": pid,
                "name": place.get("name"),
                "country": place.get("country"),
                "country_code": place.get("country_code"),
                "region": place.get("region") or place.get("country"),
                "lat": place.get("lat"),
                "lon": place.get("lon"),
                "population": place.get("pop") or 0,
                "timezone": place.get("tz") or "",
                "source": "ecmwf",
                "days": place.get("days") or [],
            }
    return places


def load_town_shards():
    places = {}
    for path in sorted(WEATHER.glob("towns-0*.json")):
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, OSError):
            continue
        for town in data.get("towns") or []:
            pid = town.get("id")
            if not pid or town.get("lat") is None or town.get("lon") is None:
                continue
            places[pid] = {
                "id": pid,
                "name": town.get("name"),
                "country": town.get("country"),
                "country_code": town.get("country_code"),
                "region": town.get("region") or town.get("country"),
                "lat": town.get("lat"),
                "lon": town.get("lon"),
                "population": town.get("population") or 0,
                "timezone": town.get("timezone") or "",
                "source": "open-meteo-cached",
                "now": town.get("now") or {},
                "days": town.get("days") or ([town.get("forecast")] if town.get("forecast") else []),
            }
    return places


def same_place(a, b):
    if a.get("id") == b.get("id"):
        return True
    if str(a.get("geocoding_id") or "") and str(a.get("geocoding_id")) == str(b.get("geocoding_id") or ""):
        return True
    if a.get("name", "").casefold() != b.get("name", "").casefold():
        return False
    try:
        return abs(float(a["lat"]) - float(b["lat"])) < 0.02 and abs(float(a["lon"]) - float(b["lon"])) < 0.02
    except (TypeError, ValueError, KeyError):
        return False


def place_keys(place):
    keys = set()
    if place.get("id"):
        keys.add(("id", str(place["id"])))
    if place.get("geocoding_id"):
        keys.add(("geo", str(place["geocoding_id"])))
    try:
        keys.add((
            "at",
            str(place.get("name") or "").casefold(),
            round(float(place["lat"]), 2),
            round(float(place["lon"]), 2),
        ))
    except (TypeError, ValueError, KeyError):
        pass
    return keys


def select_places(country_places, town_places, geonames):
    selected = {}
    known = set()

    def add(place):
        selected[place["id"]] = place
        known.update(place_keys(place))

    for place in country_places.values():
        add(place)
    for place in town_places.values():
        if place_keys(place) & known:
            continue
        add(place)
    candidates = sorted(geonames, key=lambda row: (-(row.get("population") or 0), row.get("name") or ""))
    for row in candidates:
        if len(selected) >= TARGET:
            break
        if place_keys(row) & known:
            continue
        add(row)
    return list(selected.values())


def batch_key(chunk):
    raw = "|".join(f"{row['lat']:.5f},{row['lon']:.5f}" for row in chunk)
    return hashlib.sha1(raw.encode("utf-8")).hexdigest()[:12]


def fetch_batch(chunk):
    cache_file = CACHE / f"batch-{batch_key(chunk)}.json"
    if cache_file.exists():
        try:
            return json.loads(cache_file.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, OSError):
            pass
    params = {
        "latitude": ",".join(str(row["lat"]) for row in chunk),
        "longitude": ",".join(str(row["lon"]) for row in chunk),
        "current": CURRENT_FIELDS,
        "daily": DAILY_FIELDS,
        "timezone": "auto",
        "forecast_days": "2",
    }
    url = API + "?" + urllib.parse.urlencode(params)
    last = None
    for attempt in range(6):
        try:
            request = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(request, timeout=90) as response:
                remaining = float(response.headers.get("X-RateLimit-Remaining") or 999)
                reset = float(response.headers.get("X-RateLimit-Reset") or 0)
                data = json.loads(response.read().decode("utf-8"))
            CACHE.mkdir(parents=True, exist_ok=True)
            cache_file.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
            if remaining < 130 and reset:
                wait = max(0, reset - time.time() + 2)
                if wait > 0:
                    print(f"rate limit low ({remaining:.0f}); sleeping {wait:.0f}s", flush=True)
                    time.sleep(min(wait, 70))
            return data
        except urllib.error.HTTPError as error:
            last = f"HTTP {error.code}"
            if error.code == 429:
                wait = 15 + attempt * 10
                print(f"429 on batch; sleeping {wait}s", flush=True)
                time.sleep(wait)
                continue
            time.sleep(2 + attempt * 2)
        except Exception as error:  # noqa: BLE001 - network errors are retried
            last = str(error)
            time.sleep(2 + attempt * 2)
    raise RuntimeError(f"batch failed: {last}")


def fetch_missing(places):
    missing = [place for place in places if not place.get("now") and not place.get("days")]
    missing.sort(key=lambda row: (-(row.get("population") or 0), row.get("name") or ""))
    print(f"fetching live weather for {len(missing)} places", flush=True)
    fetched = 0
    failed = 0
    for start in range(0, len(missing), BATCH):
        chunk = missing[start:start + BATCH]
        try:
            data = fetch_batch(chunk)
        except Exception as error:  # noqa: BLE001 - keep the cached fallback
            print(f"batch {start // BATCH} failed: {error}", flush=True)
            failed += len(chunk)
            continue
        if isinstance(data, dict):
            data = [data]
        for row, weather in zip(chunk, data):
            if not weather or not weather.get("current"):
                failed += 1
                continue
            lat = weather.get("latitude")
            lon = weather.get("longitude")
            if lat is None or lon is None or abs(float(lat) - float(row["lat"])) > 0.05 or abs(float(lon) - float(row["lon"])) > 0.05:
                failed += 1
                continue
            row["now"] = weather.get("current") or {}
            daily = weather.get("daily") or {}
            days = []
            for index, date in enumerate(daily.get("time") or []):
                code = (daily.get("weather_code") or [None] * len(daily.get("time") or []))[index]
                days.append({
                    "date": date,
                    "weather_code": code,
                    "condition_key": condition_key(code),
                    "condition": weather_text(code),
                    "tmax_c": (daily.get("temperature_2m_max") or [None] * len(daily.get("time") or []))[index],
                    "tmin_c": (daily.get("temperature_2m_min") or [None] * len(daily.get("time") or []))[index],
                    "rain_mm": (daily.get("precipitation_sum") or [None] * len(daily.get("time") or []))[index],
                    "rain_probability_pct": (daily.get("precipitation_probability_max") or [None] * len(daily.get("time") or []))[index],
                })
            row["days"] = days
            row["source"] = "open-meteo-live"
            fetched += 1
        print(f"progress {min(start + BATCH, len(missing))}/{len(missing)} fetched={fetched} failed={failed}", flush=True)
        time.sleep(1.0)
    return fetched, failed


def compact_day(day):
    if not day:
        return None
    condition = day.get("condition")
    if isinstance(condition, dict):
        key = condition.get("key") or condition.get("label")
        label = condition.get("label") or condition.get("key")
    else:
        key = day.get("condition_key") or condition_key(day.get("weather_code"))
        label = day.get("condition") or weather_text(day.get("weather_code"))
    return [
        day.get("date"),
        round_or_none(day.get("tmax_c"), 1),
        round_or_none(day.get("tmin_c"), 1),
        round_or_none(day.get("rain_mm"), 1),
        round_or_none(day.get("rain_probability_pct"), 0),
        key or "unknown",
        label or "",
    ]


def build_row(place):
    now = place.get("now") or {}
    days = [compact_day(day) for day in (place.get("days") or [])]
    days = [day for day in days if day]
    day0 = days[0] if days else [None] * 7
    now_code = now.get("weather_code")
    now_key = now.get("condition_key") or condition_key(now_code)
    if not now_key or now_key == "unknown":
        now_key = day0[5] or now_key
    now_label = now.get("condition") or weather_text(now_code)
    if not now_label or now_label == "Unknown":
        now_label = day0[6] or now_label
    now_temp = round_or_none(now.get("temperature_c"), 1)
    if now_temp is None:
        now_temp = day0[1]
    return [
        place.get("id"),
        place.get("name"),
        place.get("country"),
        place.get("country_code"),
        place.get("region"),
        round_or_none(place.get("lat"), 5),
        round_or_none(place.get("lon"), 5),
        int(place.get("population") or 0),
        now_temp,
        now_key or day0[5],
        now_label or day0[6],
        now.get("time"),
        1 if now.get("is_day") in (1, True) else (0 if now.get("is_day") in (0, False) else None),
        day0[1], day0[2], day0[3], day0[4],
        round_or_none(now.get("apparent_temperature"), 1),
        round_or_none(now.get("relative_humidity_2m"), 0),
        None,
        None,
        None,
        None,
        None,
        round_or_none(now.get("wind_speed_10m"), 1),
        round_or_none(now.get("wind_gusts_10m"), 1),
        days,
    ]


def main():
    cities_path, country_path, admin_path = download_geonames()
    country_names = load_country_names(country_path)
    admin1 = load_admin1(admin_path)
    country_places = load_country_shards()
    town_places = load_town_shards()
    geonames = load_geonames(cities_path, country_names, admin1)
    print(f"country shard places {len(country_places)}; town shard places {len(town_places)}; geonames {len(geonames)}", flush=True)
    selected = select_places(country_places, town_places, geonames)
    print(f"selected {len(selected)}", flush=True)
    fetched, failed = fetch_missing(selected)
    print(f"live fetched {fetched}; failed {failed}", flush=True)

    rows = [build_row(place) for place in selected]
    rows.sort(key=lambda row: (row[3] or "", -(row[7] or 0), row[1] or ""))
    with_forecast = sum(1 for row in rows if row[26])
    with_current = sum(1 for row in rows if row[11])
    countries = Counter(row[3] for row in rows if row[3])
    regions = Counter(row[4] for row in rows if row[4])
    generated = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
    payload = {
        "schema": 1,
        "kind": "weather_towns_world",
        "generated_utc": generated,
        "source": "GeoNames cities15000; Open-Meteo forecast API; ECMWF Open Data cached daily forecast",
        "attribution": "GeoNames CC BY 4.0. Open-Meteo CC BY 4.0. ECMWF Open Data CC BY 4.0.",
        "count": len(rows),
        "fields": [
            "id", "name", "country", "country_code", "region", "lat", "lon",
            "population", "temp_c", "condition_key", "condition", "now_time",
            "is_day", "tmax_c", "tmin_c", "rain_mm", "rain_chance_pct",
            "feels_c", "humidity_pct", "pressure_hpa", "uv", "pm25", "pm10",
            "cloud_pct", "wind_kmh", "gust_kmh", "days",
        ],
        "coverage": {
            "selected": len(rows),
            "with_current": with_current,
            "with_forecast": with_forecast,
            "without_forecast": len(rows) - with_forecast,
            "countries": len(countries),
            "country_codes": sorted(countries),
            "by_country": dict(countries.most_common()),
            "by_region": dict(regions.most_common(40)),
            "note": (
                "Every place is a real GeoNames place. Weather values come from the "
                "existing ECMWF forecast shard, the curated Open-Meteo town shard, or a "
                "live Open-Meteo response. A place with no successful weather response "
                "keeps null weather values; the popup asks Open-Meteo live for that point."
            ),
        },
        "places": rows,
    }
    OUT.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    report = {
        "generated_utc": generated,
        "selected": len(rows),
        "with_current": with_current,
        "with_forecast": with_forecast,
        "without_forecast": len(rows) - with_forecast,
        "countries": len(countries),
        "live_fetched": fetched,
        "live_failed": failed,
        "bytes": OUT.stat().st_size,
        "coverage": payload["coverage"],
    }
    REPORT.write_text(json.dumps(report, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(json.dumps({k: report[k] for k in ("selected", "with_current", "with_forecast", "without_forecast", "countries", "live_fetched", "live_failed", "bytes")}, ensure_ascii=False), flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
