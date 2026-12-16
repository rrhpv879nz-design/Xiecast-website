#!/usr/bin/env python3
"""Build a global rain watch from the Open-Meteo forecast.

This is a rain watch, not a flood or landslide prediction. It uses fixed
global thresholds because the repository does not hold local rainfall
climatology for every town. A point is published only when the forecast
crosses a threshold:

  watch  24 h >= 50 mm, or 3 h >= 30 mm, or 1 h >= 15 mm
  alert  24 h >= 100 mm, or 3 h >= 60 mm, or 1 h >= 30 mm

Open-Meteo data is CC BY 4.0. The county and province names come from the
GeoNames place list, also CC BY 4.0.
"""
from __future__ import annotations

import argparse
import datetime
import json
import math
import urllib.parse
import urllib.request
from pathlib import Path

API = "https://api.open-meteo.com/v1/forecast"
USER_AGENT = "XieCast rain watch (https://xiecast.com)"

# South America first: the official national feeds are manual, so the forecast
# is the only automatic signal on the map. Then the towns the owner named and
# the other flood belts.
PLACES = [
    ("Rio de Janeiro", "Brazil", -22.91, -43.17), ("São Paulo", "Brazil", -23.55, -46.63),
    ("Belo Horizonte", "Brazil", -19.92, -43.94), ("Salvador", "Brazil", -12.97, -38.50),
    ("Recife", "Brazil", -8.05, -34.88), ("Porto Alegre", "Brazil", -30.03, -51.23),
    ("Manaus", "Brazil", -3.10, -60.02), ("Belém", "Brazil", -1.46, -48.50),
    ("Brasília", "Brazil", -15.79, -47.88), ("Buenos Aires", "Argentina", -34.60, -58.38),
    ("Córdoba", "Argentina", -31.42, -64.18), ("Rosario", "Argentina", -32.95, -60.65),
    ("Santiago", "Chile", -33.45, -70.67), ("Valparaíso", "Chile", -33.05, -71.62),
    ("Concepción", "Chile", -36.83, -73.05), ("Lima", "Peru", -12.05, -77.04),
    ("Arequipa", "Peru", -16.41, -71.54), ("Cusco", "Peru", -13.53, -71.97),
    ("Iquitos", "Peru", -3.75, -73.25), ("Bogotá", "Colombia", 4.71, -74.07),
    ("Medellín", "Colombia", 6.24, -75.58), ("Cali", "Colombia", 3.45, -76.53),
    ("Cartagena", "Colombia", 10.39, -75.51), ("Quito", "Ecuador", -0.18, -78.47),
    ("Guayaquil", "Ecuador", -2.17, -79.92), ("La Paz", "Bolivia", -16.50, -68.15),
    ("Santa Cruz", "Bolivia", -17.78, -63.18), ("Cochabamba", "Bolivia", -17.39, -66.16),
    ("Asunción", "Paraguay", -25.26, -57.58), ("Montevideo", "Uruguay", -34.90, -56.16),
    ("Caracas", "Venezuela", 10.48, -66.90), ("Maracaibo", "Venezuela", 10.65, -71.64),
    ("Bangkok", "Thailand", 13.76, 100.50), ("Chiang Mai", "Thailand", 18.79, 98.99),
    ("Phetchabun", "Thailand", 16.42, 101.16), ("Lom Sak", "Thailand", 16.78, 101.24),
    ("Hat Yai", "Thailand", 7.01, 100.47), ("Phuket", "Thailand", 7.88, 98.39),
    ("Nakhon Ratchasima", "Thailand", 14.97, 102.10), ("Udon Thani", "Thailand", 17.42, 102.79),
    ("Khon Kaen", "Thailand", 16.43, 102.84), ("Manila", "Philippines", 14.60, 120.98),
    ("Cebu", "Philippines", 10.32, 123.89), ("Davao", "Philippines", 7.19, 125.46),
    ("Tacloban", "Philippines", 11.24, 125.00), ("Jakarta", "Indonesia", -6.21, 106.85),
    ("Surabaya", "Indonesia", -7.25, 112.75), ("Bandung", "Indonesia", -6.92, 107.61),
    ("Medan", "Indonesia", 3.59, 98.67), ("Makassar", "Indonesia", -5.15, 119.43),
    ("Hanoi", "Vietnam", 21.03, 105.85), ("Ho Chi Minh City", "Vietnam", 10.82, 106.63),
    ("Da Nang", "Vietnam", 16.05, 108.22), ("Mumbai", "India", 19.08, 72.88),
    ("Kolkata", "India", 22.57, 88.36), ("Chennai", "India", 13.08, 80.27),
    ("Dhaka", "Bangladesh", 23.81, 90.41), ("Karachi", "Pakistan", 24.86, 67.01),
    ("Lahore", "Pakistan", 31.55, 74.34), ("Colombo", "Sri Lanka", 6.93, 79.85),
    ("Nairobi", "Kenya", -1.29, 36.82), ("Mombasa", "Kenya", -4.04, 39.67),
    ("Addis Ababa", "Ethiopia", 9.03, 38.74), ("Maputo", "Mozambique", -25.97, 32.57),
    ("Lagos", "Nigeria", 6.52, 3.38), ("Abuja", "Nigeria", 9.06, 7.49),
    ("Accra", "Ghana", 5.56, -0.20), ("Dakar", "Senegal", 14.72, -17.47),
    ("Guatemala City", "Guatemala", 14.63, -90.51), ("San Salvador", "El Salvador", 13.69, -89.22),
    ("Tegucigalpa", "Honduras", 14.07, -87.19), ("Managua", "Nicaragua", 12.11, -86.24),
    ("San José", "Costa Rica", 9.93, -84.09), ("Panama City", "Panama", 8.98, -79.52),
    ("Santo Domingo", "Dominican Republic", 18.49, -69.93), ("Port-au-Prince", "Haiti", 18.59, -72.31),
    ("Havana", "Cuba", 23.11, -82.37), ("Kingston", "Jamaica", 17.98, -76.79),
    ("London", "United Kingdom", 51.51, -0.13), ("Cardiff", "United Kingdom", 51.48, -3.18),
    ("Edinburgh", "United Kingdom", 55.95, -3.19), ("Belfast", "United Kingdom", 54.60, -5.93),
    ("Dublin", "Ireland", 53.35, -6.26), ("Cork", "Ireland", 51.90, -8.47),
    ("Sydney", "Australia", -33.87, 151.21), ("Brisbane", "Australia", -27.47, 153.03),
    ("Auckland", "New Zealand", -36.85, 174.76), ("Tokyo", "Japan", 35.68, 139.69),
    ("Seoul", "South Korea", 37.57, 126.98), ("Istanbul", "Türkiye", 41.01, 28.98),
    ("Athens", "Greece", 37.98, 23.73), ("Rome", "Italy", 41.90, 12.50),
    ("Madrid", "Spain", 40.42, -3.70), ("Lisbon", "Portugal", 38.72, -9.14),
    ("Mexico City", "Mexico", 19.43, -99.13), ("Los Angeles", "United States", 34.05, -118.24),
    ("Houston", "United States", 29.76, -95.37), ("Miami", "United States", 25.76, -80.19),
    ("New York", "United States", 40.71, -74.01), ("Toronto", "Canada", 43.65, -79.38),
    ("Vancouver", "Canada", 49.28, -123.12), ("Calgary", "Canada", 51.05, -114.07),
]

THRESHOLDS = {
    "watch": "24 h >= 50 mm, or 3 h >= 30 mm, or 1 h >= 15 mm",
    "alert": "24 h >= 100 mm, or 3 h >= 60 mm, or 1 h >= 30 mm",
}


def haversine(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    radius = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * radius * math.asin(math.sqrt(a))


def fetch_batch(batch: list[tuple[str, str, float, float]]) -> list[dict]:
    params = {
        "latitude": ",".join(f"{item[2]:.4f}" for item in batch),
        "longitude": ",".join(f"{item[3]:.4f}" for item in batch),
        "hourly": "precipitation",
        "past_days": "1",
        "forecast_days": "3",
        "timezone": "UTC",
    }
    url = API + "?" + urllib.parse.urlencode(params)
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=60) as response:
        payload = json.loads(response.read().decode("utf-8"))
    return payload if isinstance(payload, list) else [payload]


def level_for(rain24: float, max3: float, max1: float) -> str | None:
    if rain24 >= 100 or max3 >= 60 or max1 >= 30:
        return "alert"
    if rain24 >= 50 or max3 >= 30 or max1 >= 15:
        return "watch"
    return None


def nearest_county(lat: float, lon: float, places: list, counties: dict) -> dict:
    best = None
    best_km = 1e9
    for row in places:
        km = haversine(lat, lon, float(row[5]), float(row[6]))
        if km < best_km:
            best_km = km
            best = row
    if not best or best_km > 25:
        return {}
    entry = counties.get(best[0]) or {}
    return {
        "county": entry.get("county"),
        "county_country": entry.get("country"),
        "county_level": entry.get("level"),
        "nearest_place": best[1],
        "distance_km": round(best_km, 1),
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--site", default=".")
    args = parser.parse_args()
    site = Path(args.site).resolve()

    mini = json.loads((site / "data" / "weather" / "mini.json").read_text(encoding="utf-8"))
    county_payload = json.loads((site / "data" / "weather" / "place-counties.json").read_text(encoding="utf-8"))
    places = mini.get("places", [])
    counties = county_payload.get("places", {})

    points = []
    errors = []
    now = datetime.datetime.now(datetime.timezone.utc)
    checked = now.strftime("%Y-%m-%dT%H:%M:%SZ")
    for start in range(0, len(PLACES), 50):
        batch = PLACES[start:start + 50]
        try:
            results = fetch_batch(batch)
        except Exception as exc:  # noqa: BLE001 - keep the other batches
            errors.append(f"batch {start}: {exc}")
            continue
        if len(results) != len(batch):
            errors.append(f"batch {start}: expected {len(batch)} results, got {len(results)}")
            continue
        for item, result in zip(batch, results):
            name, country, lat, lon = item
            hourly = result.get("hourly") or {}
            times = hourly.get("time") or []
            rain = hourly.get("precipitation") or []
            if not times or len(times) != len(rain):
                errors.append(f"{name}: no hourly precipitation")
                continue
            current = now.replace(minute=0, second=0, microsecond=0)
            index = next((i for i, stamp in enumerate(times)
                          if datetime.datetime.fromisoformat(stamp).replace(tzinfo=datetime.timezone.utc) >= current), 24)
            next24 = sum(float(v or 0) for v in rain[index:index + 24])
            next72 = sum(float(v or 0) for v in rain[index:index + 72])
            max1 = max((float(v or 0) for v in rain[index:index + 48]), default=0)
            max3 = max((sum(float(v or 0) for v in rain[i:i + 3])
                        for i in range(index, min(index + 46, max(index, len(rain) - 2)))), default=0)
            level = level_for(next24, max3, max1)
            if not level:
                continue
            place = nearest_county(lat, lon, places, counties)
            points.append({
                "name": name,
                "country": country,
                "lat": lat,
                "lon": lon,
                "level": level,
                "rain_1h": round(max1, 1),
                "rain_3h": round(max3, 1),
                "rain_24h": round(next24, 1),
                "rain_72h": round(next72, 1),
                "source": "Open-Meteo forecast",
                "checked_utc": checked,
                **place,
            })

    points.sort(key=lambda p: (0 if p["level"] == "alert" else 1, -p["rain_24h"], p["name"]))
    payload = {
        "generated_utc": checked,
        "source": "Open-Meteo forecast API (CC BY 4.0); GeoNames place and county list (CC BY 4.0)",
        "note": ("A rain watch, not a flood or landslide prediction. Fixed global thresholds; "
                 "not local climatology. A blank list means no place in the watch list crossed "
                 "a threshold, not that no flood exists."),
        "thresholds": THRESHOLDS,
        "checked": len(PLACES),
        "points": points,
        "errors": errors,
    }
    out = site / "data" / "globe" / "rain-watch.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"checked {len(PLACES)} places; {len(points)} above threshold; {len(errors)} errors; wrote {out}")


if __name__ == "__main__":
    main()
