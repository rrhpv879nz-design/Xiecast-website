#!/usr/bin/env python3
"""Refresh a small, named city list from Open-Meteo.

The main weather board is a large ECMWF snapshot. This separate snapshot is a
fast, regular check on the places the owner asks about most: UK and Ireland in
winter, Thailand including Pattaya, China, South America and a few global
cities. A place with no forecast is written as no forecast, never filled with a
substitute number.
"""
from __future__ import annotations

import datetime as dt
import json
import math
import re
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
WEATHER = DATA / "weather"
OUT = WEATHER / "city-refresh.json"
INDEX = WEATHER / "index.json"
MINI = WEATHER / "mini.json"
API = "https://api.open-meteo.com/v1/forecast"
EONET = "https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=100"
UA = {"User-Agent": "XieCast city weather refresh (hello@xiecast.com)"}
BATCH = 50

CITIES = [
    # UK and Ireland, winter
    ("London", "United Kingdom", 51.5074, -0.1278),
    ("Birmingham", "United Kingdom", 52.4862, -1.8904),
    ("Manchester", "United Kingdom", 53.4808, -2.2426),
    ("Leeds", "United Kingdom", 53.8008, -1.5491),
    ("Liverpool", "United Kingdom", 53.4084, -2.9916),
    ("Newcastle upon Tyne", "United Kingdom", 54.9783, -1.6178),
    ("Glasgow", "United Kingdom", 55.8642, -4.2518),
    ("Edinburgh", "United Kingdom", 55.9533, -3.1883),
    ("Cardiff", "United Kingdom", 51.4816, -3.1791),
    ("Belfast", "United Kingdom", 54.5973, -5.9301),
    ("Dublin", "Ireland", 53.3498, -6.2603),
    ("Cork", "Ireland", 51.8985, -8.4756),
    ("Galway", "Ireland", 53.2707, -9.0568),
    ("Limerick", "Ireland", 52.6638, -8.6267),
    ("Waterford", "Ireland", 52.2592, -7.1101),
    # Thailand and nearby
    ("Pattaya", "Thailand", 12.9236, 100.8825),
    ("Bangkok", "Thailand", 13.7563, 100.5018),
    ("Chiang Mai", "Thailand", 18.7883, 98.9853),
    ("Phuket", "Thailand", 7.8804, 98.3923),
    ("Hat Yai", "Thailand", 7.0084, 100.4767),
    ("Khon Kaen", "Thailand", 16.4419, 102.8350),
    # China and Hong Kong
    ("Beijing", "China", 39.9042, 116.4074),
    ("Shanghai", "China", 31.2304, 121.4737),
    ("Shenzhen", "China", 22.5431, 114.0579),
    ("Guangzhou", "China", 23.1291, 113.2644),
    ("Chengdu", "China", 30.5728, 104.0668),
    ("Chongqing", "China", 29.5630, 106.5516),
    ("Wuhan", "China", 30.5928, 114.3055),
    ("Hangzhou", "China", 30.2741, 120.1551),
    ("Xi'an", "China", 34.3416, 108.9398),
    ("Hong Kong", "Hong Kong", 22.3193, 114.1694),
    ("Macau", "Macau", 22.1987, 113.5439),
    ("Taipei", "Taiwan", 25.0330, 121.5654),
    # South America
    ("São Paulo", "Brazil", -23.5505, -46.6333),
    ("Rio de Janeiro", "Brazil", -22.9068, -43.1729),
    ("Brasília", "Brazil", -15.7939, -47.8828),
    ("Salvador", "Brazil", -12.9777, -38.5016),
    ("Recife", "Brazil", -8.0476, -34.8770),
    ("Fortaleza", "Brazil", -3.7319, -38.5267),
    ("Manaus", "Brazil", -3.1190, -60.0217),
    ("Porto Alegre", "Brazil", -30.0346, -51.2177),
    ("Buenos Aires", "Argentina", -34.6037, -58.3816),
    ("Santiago", "Chile", -33.4489, -70.6693),
    ("Lima", "Peru", -12.0464, -77.0428),
    ("Callao", "Peru", -12.0566, -77.1181),
    ("Piura", "Peru", -5.1945, -80.6328),
    ("Trujillo", "Peru", -8.1116, -79.0287),
    ("Guayaquil", "Ecuador", -2.1709, -79.9224),
    ("Quito", "Ecuador", -0.1807, -78.4678),
    ("Bogotá", "Colombia", 4.7110, -74.0721),
    ("Medellín", "Colombia", 6.2442, -75.5812),
    ("La Paz", "Bolivia", -16.4897, -68.1193),
    ("Montevideo", "Uruguay", -34.9011, -56.1645),
    ("Asunción", "Paraguay", -25.2637, -57.5759),
    ("Caracas", "Venezuela", 10.4806, -66.9036),
    # High-risk flood and El Nino cities (first wave)
    ("Manila", "Philippines", 14.5995, 120.9842),
    ("Cebu", "Philippines", 10.3157, 123.8854),
    ("Jakarta", "Indonesia", -6.2088, 106.8456),
    ("Dhaka", "Bangladesh", 23.8103, 90.4125),
    ("Kolkata", "India", 22.5726, 88.3639),
    ("Chennai", "India", 13.0827, 80.2707),
    ("Karachi", "Pakistan", 24.8607, 67.0011),
    ("Beira", "Mozambique", -19.8437, 34.8389),
    ("Maputo", "Mozambique", -25.9692, 32.5732),
    ("Nairobi", "Kenya", -1.2921, 36.8219),
    ("Addis Ababa", "Ethiopia", 9.0320, 38.7469),
    ("Brisbane", "Australia", -27.4698, 153.0251),
    ("Rockhampton", "Australia", -23.3791, 150.5100),
    ("Cairns", "Australia", -16.9186, 145.7781),
    ("Chiclayo", "Peru", -6.7714, -79.8409),
    ("Iquitos", "Peru", -3.7437, -73.2516),
    ("Belem", "Brazil", -1.4558, -48.4902),
    ("Macapa", "Brazil", 0.0349, -51.0694),
    ("Santa Cruz", "Bolivia", -17.7833, -63.1821),
    ("New Orleans", "United States", 29.9511, -90.0715),
    ("Tampa", "United States", 27.9506, -82.4572),
    ("San Juan", "Puerto Rico", 18.4655, -66.1057),
    ("Port-au-Prince", "Haiti", 18.5944, -72.3074),
    ("Santo Domingo", "Dominican Republic", 18.4861, -69.9312),
    ("Havana", "Cuba", 23.1136, -82.3666),
    ("Guatemala City", "Guatemala", 14.6349, -90.5069),
    ("San Salvador", "El Salvador", 13.6929, -89.2182),
    ("Tegucigalpa", "Honduras", 14.0723, -87.1921),
    ("Managua", "Nicaragua", 12.1150, -86.2362),
    ("San Jose", "Costa Rica", 9.9281, -84.0907),
    ("Panama City", "Panama", 8.9824, -79.5199),
    ("Sacramento", "United States", 38.5816, -121.4944),
    ("San Diego", "United States", 32.7157, -117.1611),
    ("San Jose", "United States", 37.3382, -121.8863),
    ("Fresno", "United States", 36.7378, -119.7871),
    ("Santa Barbara", "United States", 34.4208, -119.6982),
    ("Napa", "United States", 38.2975, -122.2869),
    ("Santa Rosa", "United States", 38.4404, -122.7144),
    ("Victoria", "Canada", 48.4284, -123.3656),
    ("Kelowna", "Canada", 49.8880, -119.4960),
    ("Kamloops", "Canada", 50.6745, -120.3273),
    ("Prince George", "Canada", 53.9171, -122.7497),
    # Global reference cities
    ("New York", "United States", 40.7128, -74.0060),
    ("Los Angeles", "United States", 34.0522, -118.2437),
    ("San Francisco", "United States", 37.7749, -122.4194),
    ("Seattle", "United States", 47.6062, -122.3321),
    ("Miami", "United States", 25.7617, -80.1918),
    ("Houston", "United States", 29.7604, -95.3698),
    ("Chicago", "United States", 41.8781, -87.6298),
    ("Vancouver", "Canada", 49.2827, -123.1207),
    ("Toronto", "Canada", 43.6532, -79.3832),
    ("Mexico City", "Mexico", 19.4326, -99.1332),
    ("Sydney", "Australia", -33.8688, 151.2093),
    ("Melbourne", "Australia", -37.8136, 144.9631),
    ("Auckland", "New Zealand", -36.8485, 174.7633),
    ("Singapore", "Singapore", 1.3521, 103.8198),
    ("Tokyo", "Japan", 35.6762, 139.6503),
    ("Seoul", "South Korea", 37.5665, 126.9780),
    ("Mumbai", "India", 19.0760, 72.8777),
    ("Delhi", "India", 28.6139, 77.2090),
    ("Dubai", "United Arab Emirates", 25.2048, 55.2708),
    ("Cairo", "Egypt", 30.0444, 31.2357),
    ("Lagos", "Nigeria", 6.5244, 3.3792),
    ("Nairobi", "Kenya", -1.2921, 36.8219),
    ("Johannesburg", "South Africa", -26.2041, 28.0473),
    ("Cape Town", "South Africa", -33.9249, 18.4241),
    ("Istanbul", "Turkey", 41.0082, 28.9784),
    ("Moscow", "Russia", 55.7558, 37.6173),
    ("Paris", "France", 48.8566, 2.3522),
    ("Berlin", "Germany", 52.5200, 13.4050),
    ("Madrid", "Spain", 40.4168, -3.7038),
    ("Rome", "Italy", 41.9028, 12.4964),
    ("Amsterdam", "Netherlands", 52.3676, 4.9041),
    ("Lisbon", "Portugal", 38.7223, -9.1393),
]

HIGH_RISK = {
    "Manila", "Cebu", "Jakarta", "Dhaka", "Kolkata", "Chennai", "Karachi",
    "Beira", "Maputo", "Nairobi", "Addis Ababa", "Brisbane", "Rockhampton",
    "Cairns", "Chiclayo", "Iquitos", "Belem", "Macapa", "Santa Cruz",
    "New Orleans", "Tampa", "San Juan", "Port-au-Prince", "Santo Domingo",
    "Havana", "Guatemala City", "San Salvador", "Tegucigalpa", "Managua",
    "San Jose", "Panama City", "Sacramento", "San Diego", "Fresno",
    "Santa Barbara", "Napa", "Santa Rosa", "Victoria", "Kelowna", "Kamloops",
    "Prince George", "Piura", "Guayaquil", "Lima", "Trujillo", "Houston",
    "Miami", "Auckland",
}

WMO = {
    0: "Clear", 1: "Mainly clear", 2: "Partly cloudy", 3: "Overcast",
    45: "Fog", 48: "Rime fog", 51: "Light drizzle", 53: "Drizzle",
    55: "Heavy drizzle", 56: "Freezing drizzle", 57: "Freezing drizzle",
    61: "Light rain", 63: "Rain", 65: "Heavy rain", 66: "Freezing rain",
    67: "Freezing rain", 71: "Light snow", 73: "Snow", 75: "Heavy snow",
    77: "Snow grains", 80: "Light showers", 81: "Showers", 82: "Heavy showers",
    85: "Snow showers", 86: "Heavy snow showers", 95: "Thunderstorm",
    96: "Thunderstorm with hail", 99: "Severe thunderstorm with hail",
}


def now() -> str:
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def distance_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def nasa_events() -> list[dict]:
    try:
        req = urllib.request.Request(EONET, headers=UA)
        with urllib.request.urlopen(req, timeout=30) as resp:
            events = json.load(resp).get("events", [])
    except Exception:
        return []
    rows = []
    for event in events:
        geometry = event.get("geometry") or []
        if not geometry:
            continue
        coords = geometry[-1].get("coordinates") or []
        if len(coords) < 2:
            continue
        rows.append({
            "title": event.get("title"),
            "category": ((event.get("categories") or [{}])[0]).get("title", "Event"),
            "lon": coords[0], "lat": coords[1],
            "date": geometry[-1].get("date"),
            "link": event.get("link"),
        })
    return rows


def main() -> int:
    main_names = set()
    if MINI.exists():
        for row in json.loads(MINI.read_text()).get("places", []):
            main_names.add((str(row[1]).lower(), str(row[3]).lower()))
    main_meta = json.loads(INDEX.read_text()) if INDEX.exists() else {}

    results = []
    for start in range(0, len(CITIES), BATCH):
        batch = CITIES[start:start + BATCH]
        query = urllib.parse.urlencode({
            "latitude": ",".join(str(c[2]) for c in batch),
            "longitude": ",".join(str(c[3]) for c in batch),
            "daily": "weather_code,temperature_2m_max,temperature_2m_min,"
                     "precipitation_sum,precipitation_probability_max,wind_gusts_10m_max",
            "timezone": "auto",
            "forecast_days": "5",
            "current": "temperature_2m,precipitation,weather_code,wind_gusts_10m,is_day",
            "minutely_15": "precipitation",
        })
        payload = None
        error = None
        try:
            req = urllib.request.Request(API + "?" + query, headers=UA)
            with urllib.request.urlopen(req, timeout=40) as resp:
                payload = json.load(resp)
        except Exception as exc:
            error = f"{type(exc).__name__}: {exc}"
        if isinstance(payload, dict):
            payload = [payload]
        payload = payload or []
        for i, (name, country, lat, lon) in enumerate(batch):
            row = payload[i] if i < len(payload) else {}
            daily = row.get("daily") or {}
            current = row.get("current") or {}
            minutely = row.get("minutely_15") or {}
            rain15 = minutely.get("precipitation") or []
            code_now = current.get("weather_code")
            live = {
                "time": current.get("time"),
                "temperature_c": current.get("temperature_2m"),
                "rain_mm": current.get("precipitation"),
                "weather_code": code_now,
                "condition": WMO.get(code_now, "Unknown") if code_now is not None else None,
                "gust_kmh": current.get("wind_gusts_10m"),
                "is_day": current.get("is_day"),
                "next_15m_mm": round(rain15[0], 2) if rain15 else None,
                "next_60m_mm": round(sum(v for v in rain15[:4] if v is not None), 2) if rain15 else None,
            }
            days = []
            for j, date in enumerate(daily.get("time") or []):
                code = (daily.get("weather_code") or [None])[j]
                days.append({
                    "date": date,
                    "weather_code": code,
                    "condition": WMO.get(code, "Unknown"),
                    "tmax_c": (daily.get("temperature_2m_max") or [None])[j],
                    "tmin_c": (daily.get("temperature_2m_min") or [None])[j],
                    "rain_mm": (daily.get("precipitation_sum") or [None])[j],
                    "rain_probability_pct": (daily.get("precipitation_probability_max") or [None])[j],
                    "gust_kmh": (daily.get("wind_gusts_10m_max") or [None])[j],
                })
            results.append({
                "id": slug(name + "-" + country),
                "name": name,
                "country": country,
                "lat": lat,
                "lon": lon,
                "in_main_snapshot": (name.lower(), country.lower()) in main_names,
                "focus": "high" if name in HIGH_RISK else "standard",
                "status": "ok" if days else "no forecast returned",
                "now": live,
                "days": days[:1],
                "error": error,
            })

    camera_file = WEATHER.parent / "camera-alert-snapshots.json"
    camera_data = json.loads(camera_file.read_text()) if camera_file.exists() else {}
    camera_nets = camera_data.get("networks", [])
    camera_match = {
        "London": "Transport for London",
        "Los Angeles": "Caltrans",
        "San Francisco": "Caltrans",
        "Sacramento": "Caltrans",
        "San Diego": "Caltrans",
        "San Jose": "Caltrans",
        "Fresno": "Caltrans",
        "Santa Barbara": "Caltrans",
        "Napa": "Caltrans",
        "Santa Rosa": "Caltrans",
        "Vancouver": "DriveBC",
        "Victoria": "DriveBC",
        "Kelowna": "DriveBC",
        "Kamloops": "DriveBC",
        "Prince George": "DriveBC",
    }
    for row in results:
        needle = camera_match.get(row["name"])
        if not needle:
            continue
        for net in camera_nets:
            if needle in net.get("name", ""):
                row["camera"] = {
                    "network": net.get("name"),
                    "place": net.get("place"),
                    "label": net.get("label"),
                    "dominant_band": net.get("dominant_band"),
                    "sampled": net.get("sampled"),
                    "answered": net.get("answered"),
                    "checked_utc": net.get("checked_utc"),
                }
                break

    eonet = nasa_events()
    for row in results:
        nearest = None
        for event in eonet:
            km = distance_km(row["lat"], row["lon"], event["lat"], event["lon"])
            if km <= 750 and (nearest is None or km < nearest["distance_km"]):
                nearest = {
                    "title": event["title"], "category": event["category"],
                    "distance_km": round(km), "date": event["date"],
                    "link": event["link"],
                }
        if nearest:
            row["nasa"] = nearest

    with_data = [r for r in results if r["status"] == "ok"]
    payload = {
        "status": "ok" if with_data else "unavailable",
        "generated_utc": now(),
        "source": "Open-Meteo forecast API (best_match model blend)",
        "attribution": "Weather data by Open-Meteo.com, CC BY 4.0. Open-Meteo blends national weather models; this is not the ECMWF 0.25° snapshot used by the main board.",
        "note": "A city with no forecast is written as no forecast. It is never filled with a substitute number.",
        "camera_note": "Where a camera network covers the city, the camera check is shown before the forecast. A still cannot prove rain; it compares this frame with that camera's own recent history.",
        "nasa": {"source": "NASA EONET open events", "events": len(eonet), "note": "Nearby open natural events within 750 km, context only."},
        "main_snapshot": {
            "generated_utc": main_meta.get("generated_utc"),
            "place_count": main_meta.get("place_count"),
        },
        "coverage": {
            "selected": len(results),
            "with_forecast": len(with_data),
            "without_forecast": len(results) - len(with_data),
            "not_in_main_snapshot": sum(1 for r in results if not r["in_main_snapshot"]),
            "high_risk": sum(1 for r in results if r.get("focus") == "high"),
            "with_camera": sum(1 for r in results if r.get("camera")),
            "with_now": sum(1 for r in results if (r.get("now") or {}).get("time")),
            "with_nasa": sum(1 for r in results if r.get("nasa")),
        },
        "cities": results,
    }
    OUT.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"{OUT} written: {len(with_data)} of {len(results)} cities have a forecast")
    return 0 if with_data else 1


if __name__ == "__main__":
    raise SystemExit(main())
