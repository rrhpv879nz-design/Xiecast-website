#!/usr/bin/env python3
"""Build compact, browser-ready feeds for the XieCast globe basics.

The globe must not depend on six different CORS policies. This script fetches
public feeds, keeps only the fields the map needs, and writes data/globe/*.json.
Every feed is optional: a failed source writes an error count, not fake data.
"""
from __future__ import annotations

import json
import math
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "globe"
UA = "XieCast/1.0 (https://xiecast.com; hello@xiecast.com)"


def now_utc() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def get_json(url: str, timeout: int = 40):
    request = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return json.load(response)


def get_text(url: str, timeout: int = 40) -> str:
    request = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return response.read().decode("utf-8", "replace")


def write(name: str, payload: dict) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / name
    path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"wrote {path.relative_to(ROOT)}: {len(payload.get('features', payload.get('cities', payload.get('stations', payload.get('places', [])))))} rows")


def nws_warnings() -> None:
    url = "https://api.weather.gov/alerts/active?status=actual&message_type=alert"
    try:
        data = get_json(url, 60)
        features = []
        for item in data.get("features", []):
            if not item.get("geometry"):
                continue
            props = item.get("properties", {})
            features.append({
                "type": "Feature",
                "geometry": item["geometry"],
                "properties": {
                    "headline": props.get("headline") or props.get("event") or "Weather warning",
                    "event": props.get("event"),
                    "severity": props.get("severity"),
                    "certainty": props.get("certainty"),
                    "urgency": props.get("urgency"),
                    "area": props.get("areaDesc"),
                    "expires": props.get("expires"),
                    "description": (props.get("description") or "")[:500],
                    "url": props.get("@id") or "https://www.weather.gov/",
                    "source": "NOAA NWS",
                },
            })
        write("warnings.json", {"generated_utc": now_utc(), "source": "NOAA NWS active alerts", "count": len(features), "features": features, "errors": []})
    except Exception as exc:
        write("warnings.json", {"generated_utc": now_utc(), "source": "NOAA NWS active alerts", "count": 0, "features": [], "errors": [str(exc)]})


def gdacs_events() -> None:
    types = ["TC", "FL", "VO", "TS", "WF", "EQ"]
    features = []
    errors = []
    today = datetime.now(timezone.utc).date()
    from_date = (today - timedelta(days=7)).isoformat()
    to_date = today.isoformat()
    for event_type in types:
        url = (
            "https://www.gdacs.org/gdacsapi/api/events/geteventlist/MAP"
            f"?eventtype={event_type}&fromDate={from_date}&toDate={to_date}"
        )
        try:
            data = get_json(url, 40)
        except Exception as exc:
            errors.append(f"{event_type}: {exc}")
            continue
        for item in data.get("features", []):
            props = item.get("properties", {})
            if props.get("iscurrent") != "true":
                continue
            features.append({
                "type": "Feature",
                "geometry": item.get("geometry"),
                "properties": {
                    "eventtype": props.get("eventtype"),
                    "eventid": props.get("eventid"),
                    "name": props.get("name") or props.get("eventname"),
                    "alertlevel": props.get("alertlevel"),
                    "severity": (props.get("severitydata") or {}).get("severity"),
                    "severitytext": (props.get("severitydata") or {}).get("severitytext"),
                    "country": props.get("country"),
                    "fromdate": props.get("fromdate"),
                    "todate": props.get("todate"),
                    "url": (props.get("url") or {}).get("report") or "https://www.gdacs.org/",
                    "source": "GDACS / " + (props.get("source") or "provider"),
                    "class": props.get("Class"),
                    "polygonlabel": props.get("polygonlabel"),
                },
            })
    write("gdacs.json", {"generated_utc": now_utc(), "source": "GDACS current events", "count": len(features), "features": features, "errors": errors})


def city_layers() -> None:
    try:
        source = json.loads((ROOT / "data" / "weather" / "city-refresh.json").read_text(encoding="utf-8"))
        cities = [city for city in source.get("cities", []) if city.get("lat") is not None and city.get("lon") is not None]
    except Exception as exc:
        write("cities.json", {"generated_utc": now_utc(), "source": "Open-Meteo", "count": 0, "cities": [], "errors": [str(exc)]})
        return

    output = []
    errors = []
    chunk_size = 50
    for offset in range(0, len(cities), chunk_size):
        chunk = cities[offset:offset + chunk_size]
        lat = ",".join(f"{city['lat']:.4f}" for city in chunk)
        lon = ",".join(f"{city['lon']:.4f}" for city in chunk)
        try:
            forecast = get_json(
                "https://api.open-meteo.com/v1/forecast?" + urllib.parse.urlencode({
                    "latitude": lat, "longitude": lon,
                    "current": "temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,rain,wind_speed_10m,wind_direction_10m,wind_gusts_10m",
                    "hourly": "precipitation", "past_days": "1", "forecast_days": "1", "timezone": "UTC",
                }), 45)
        except Exception as exc:
            errors.append(f"forecast {offset}: {exc}")
            forecast = []
        try:
            air = get_json(
                "https://air-quality-api.open-meteo.com/v1/air-quality?" + urllib.parse.urlencode({
                    "latitude": lat, "longitude": lon, "current": "pm2_5,pm10,us_aqi", "timezone": "UTC",
                }), 45)
        except Exception as exc:
            errors.append(f"air {offset}: {exc}")
            air = []
        forecast_rows = forecast if isinstance(forecast, list) else [forecast]
        air_rows = air if isinstance(air, list) else [air]
        for index, city in enumerate(chunk):
            frow = forecast_rows[index] if index < len(forecast_rows) else {}
            arow = air_rows[index] if index < len(air_rows) else {}
            current = frow.get("current") or {}
            hourly = frow.get("hourly") or {}
            times = hourly.get("time") or []
            values = hourly.get("precipitation") or []
            current_hour = str(current.get("time") or "")[:13]
            end = next((i for i, value in enumerate(times) if str(value)[:13] == current_hour), len(times) - 1)
            start = max(0, end - 23)
            rain_24 = sum(float(v) for v in values[start:end + 1] if isinstance(v, (int, float)))
            rain_6 = sum(float(v) for v in values[max(0, end - 5):end + 1] if isinstance(v, (int, float)))
            acurrent = arow.get("current") or {}
            output.append({
                "id": city.get("id"), "name": city.get("name"), "country": city.get("country"),
                "lat": city["lat"], "lon": city["lon"],
                "temp_c": current.get("temperature_2m"), "apparent_c": current.get("apparent_temperature"),
                "humidity_pct": current.get("relative_humidity_2m"), "condition": (city.get("now") or {}).get("condition"),
                "rain_1h": current.get("precipitation"), "rain_6h": round(rain_6, 2), "rain_24h": round(rain_24, 2),
                "wind_kmh": current.get("wind_speed_10m"), "wind_dir": current.get("wind_direction_10m"),
                "gust_kmh": current.get("wind_gusts_10m"),
                "pm2_5": acurrent.get("pm2_5"), "pm10": acurrent.get("pm10"), "us_aqi": acurrent.get("us_aqi"),
            })
    write("cities.json", {"generated_utc": now_utc(), "source": "Open-Meteo forecast and air-quality APIs", "count": len(output), "cities": output, "errors": errors})


def stations() -> None:
    stations_out = []
    errors = []
    ids = ["EGLL", "EGKK", "EGSS", "EGCC", "EGPH", "EIDW", "EICK", "EINN", "LFPG", "EHAM",
           "EDDF", "LEMD", "LIRF", "KJFK", "KLAX", "KORD", "KATL", "KDFW", "KDEN", "KSEA"]
    try:
        data = get_json("https://aviationweather.gov/api/data/metar?ids=" + ",".join(ids) + "&format=json&hours=2", 40)
        for item in data if isinstance(data, list) else []:
            if item.get("lat") is None or item.get("lon") is None:
                continue
            stations_out.append({
                "kind": "metar", "id": item.get("icaoId"), "name": item.get("name") or item.get("icaoId"),
                "lat": item["lat"], "lon": item["lon"], "temp_c": item.get("temp"),
                "dewpoint_c": item.get("dewp"), "wind_dir": item.get("wdir"), "wind_kt": item.get("wspd"),
                "gust_kt": item.get("wgst"), "visibility": item.get("visib"), "pressure_hpa": item.get("altim"),
                "flight_category": item.get("fltCat"), "time_utc": item.get("reportTime"), "raw": item.get("rawOb"),
                "source": "Aviation Weather Center METAR",
            })
    except Exception as exc:
        errors.append(f"metar: {exc}")

    try:
        text = get_text("https://www.ndbc.noaa.gov/data/latest_obs/latest_obs.txt", 40)
        for line in text.splitlines():
            if line.startswith("#") or not line.strip():
                continue
            parts = line.split()
            if len(parts) < 20:
                continue
            try:
                lat, lon = float(parts[1]), float(parts[2])
            except ValueError:
                continue
            if not (-90 <= lat <= 90 and -180 <= lon <= 180):
                continue
            def number(index):
                try:
                    return float(parts[index])
                except (ValueError, IndexError):
                    return None
            atmp = number(17)
            if atmp is None:
                continue
            stations_out.append({
                "kind": "buoy", "id": parts[0], "name": "NDBC " + parts[0], "lat": lat, "lon": lon,
                "temp_c": atmp, "water_c": number(18), "wind_dir": number(8), "wind_ms": number(9),
                "gust_ms": number(10), "wave_m": number(11), "pressure_hpa": number(15),
                "time_utc": f"{parts[3]}-{parts[4]}-{parts[5]}T{parts[6]}:{parts[7]}:00Z",
                "source": "NOAA NDBC latest observations",
            })
    except Exception as exc:
        errors.append(f"buoys: {exc}")
    write("stations.json", {"generated_utc": now_utc(), "source": "Aviation Weather Center METAR and NOAA NDBC buoys", "count": len(stations_out), "stations": stations_out, "errors": errors})


def population() -> None:
    try:
        data = json.loads((ROOT / "data" / "weather" / "mini.json").read_text(encoding="utf-8"))
        rows = []
        for place in data.get("places", []):
            try:
                rows.append({"id": place[0], "name": place[1], "region": place[2], "country": place[3], "lat": float(place[5]), "lon": float(place[6]), "pop": int(place[7])})
            except (IndexError, TypeError, ValueError):
                continue
        rows.sort(key=lambda item: item["pop"], reverse=True)
        write("population.json", {"generated_utc": now_utc(), "source": "GeoNames city population snapshot used by XieCast", "count": len(rows[:1200]), "places": rows[:1200], "errors": []})
    except Exception as exc:
        write("population.json", {"generated_utc": now_utc(), "source": "GeoNames city population snapshot used by XieCast", "count": 0, "places": [], "errors": [str(exc)]})


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    nws_warnings()
    gdacs_events()
    city_layers()
    stations()
    population()


if __name__ == "__main__":
    main()
