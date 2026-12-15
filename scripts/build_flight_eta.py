#!/usr/bin/env python3
"""Build a list of airborne aircraft over the UK/Ireland with destination ETAs.

The snapshot comes from ADS-B. Routes come from adsbdb and are cached so a
five-minute refresh only looks up callsigns it has not seen before. ETAs are a
straight-line estimate at the current ground speed, not an airline timetable.
"""
from datetime import datetime, timedelta, timezone
from pathlib import Path
import json
import math
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT = Path(__file__).resolve().parent.parent
SNAPSHOT = ROOT / "data" / "flights-uk.json"
CACHE = ROOT / "data" / "route-cache.json"
OUT = ROOT / "data" / "flight-eta-list.json"
UK_IE = {"GB", "IE", "GG", "JE", "IM"}
HEADERS = {"User-Agent": "XieCast flight board (contact: hello@xiecast.com)"}


def iso(value):
    return value.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def dist_nm(lat1, lon1, lat2, lon2):
    radius_nm = 3440.065
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * radius_nm * math.asin(math.sqrt(a))


def compact_airport(airport):
    if not airport:
        return None
    return {
        "iata": airport.get("iata_code"),
        "icao": airport.get("icao_code"),
        "name": airport.get("name"),
        "city": airport.get("municipality"),
        "country": airport.get("country_name"),
        "country_iso": airport.get("country_iso_name"),
        "lat": airport.get("latitude"),
        "lon": airport.get("longitude"),
    }


def load_cache():
    try:
        data = json.loads(CACHE.read_text())
        routes = data.get("routes")
        return routes if isinstance(routes, dict) else {}
    except (OSError, ValueError):
        return {}


def lookup_route(callsign):
    url = "https://api.adsbdb.com/v0/callsign/" + urllib.parse.quote(callsign)
    for attempt in range(2):
        try:
            request = urllib.request.Request(url, headers=HEADERS)
            with urllib.request.urlopen(request, timeout=15) as response:
                payload = json.load(response)
            route = (payload.get("response") or {}).get("flightroute")
            if not route:
                return None
            return {
                "origin": compact_airport(route.get("origin")),
                "destination": compact_airport(route.get("destination")),
                "airline": (route.get("airline") or {}).get("name"),
            }
        except urllib.error.HTTPError as exc:
            if exc.code == 429 and attempt == 0:
                time.sleep(1.5)
                continue
            return None
        except Exception:
            if attempt == 0:
                time.sleep(0.5)
                continue
            return None
    return None


def classify(origin, destination):
    if not origin or not destination:
        return "unknown"
    a = origin.get("country_iso")
    b = destination.get("country_iso")
    if a in UK_IE and b in UK_IE:
        return "domestic"
    if a in UK_IE:
        return "departing"
    if b in UK_IE:
        return "arriving"
    return "overflight"


def main() -> int:
    snapshot = json.loads(SNAPSHOT.read_text())
    now = datetime.now(timezone.utc)
    cache = load_cache()
    aircraft = []
    looked_up = 0

    for contact in snapshot.get("aircraft", []):
        altitude = contact.get("alt_ft")
        if not isinstance(altitude, int) or altitude <= 0:
            continue
        if contact.get("type") == "TWR":
            continue
        callsign = (contact.get("callsign") or "").strip().upper()
        speed = contact.get("ground_speed_kts")
        route = cache.get(callsign) if callsign else None
        if callsign and route is None and isinstance(speed, (int, float)) and speed > 60:
            route = lookup_route(callsign)
            looked_up += 1
            if route:
                cache[callsign] = route
            time.sleep(0.12)

        origin = (route or {}).get("origin")
        destination = (route or {}).get("destination")
        remaining = None
        route_distance = None
        eta = None
        route_suspect = False
        if (origin and destination and contact.get("lat") is not None and contact.get("lon") is not None
                and destination.get("lat") is not None and destination.get("lon") is not None):
            remaining = dist_nm(contact["lat"], contact["lon"], destination["lat"], destination["lon"])
            route_distance = dist_nm(origin["lat"], origin["lon"], destination["lat"], destination["lon"])
            route_suspect = remaining > route_distance * 1.4 + 100
            if isinstance(speed, (int, float)) and speed > 80 and not route_suspect:
                eta = now + timedelta(hours=remaining / speed)

        item = dict(contact)
        item.update({
            "callsign": callsign or None,
            "origin": origin,
            "destination": destination,
            "airline": (route or {}).get("airline"),
            "flight_kind": classify(origin, destination),
            "route_distance_nm": round(route_distance) if route_distance is not None else None,
            "remaining_nm": round(remaining) if remaining is not None else None,
            "eta_utc": iso(eta) if eta else None,
            "minutes_remaining": round((eta - now).total_seconds() / 60) if eta else None,
            "eta_basis": "straight line at current ground speed" if eta else ("route inconsistent with position" if route_suspect else None),
            "route_suspect": route_suspect,
        })
        aircraft.append(item)

    aircraft.sort(key=lambda x: (x["eta_utc"] is None, x["eta_utc"] or "9999"))
    counts = {}
    for item in aircraft:
        counts[item["flight_kind"]] = counts.get(item["flight_kind"], 0) + 1

    CACHE.write_text(json.dumps({
        "updated_utc": iso(now),
        "source": "adsbdb.com",
        "routes": cache,
    }, indent=2, ensure_ascii=False) + "\n")
    OUT.write_text(json.dumps({
        "generated_utc": iso(now),
        "source": "adsb.lol positions; adsbdb routes",
        "coverage": "airborne contacts in the UK & Ireland bounding box",
        "counts": {"airborne": len(aircraft), "with_eta": sum(1 for x in aircraft if x["eta_utc"]), **counts},
        "note": "ETAs are straight-line estimates at current ground speed, not airline schedules. ADS-B coverage is incomplete.",
        "aircraft": aircraft,
    }, indent=2, ensure_ascii=False) + "\n")
    print(f"wrote {OUT.relative_to(ROOT)} with {len(aircraft)} airborne aircraft, {counts}, {looked_up} new route lookups")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
