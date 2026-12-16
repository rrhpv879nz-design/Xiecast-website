#!/usr/bin/env python3
"""Add the nearest named place to wildfire and satellite-hotspot features.

The place list is the same GeoNames extract the globe search uses
(data/weather/mini.json). The nearest place is a locator, not a boundary,
a county and not a fire perimeter. GDACS publishes a wide box, so its
nearest place is measured from the box centre and is labelled that way.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import math
from pathlib import Path

EARTH_KM = 6371.0
CELL = 1.0


def load_places(path: Path, county_path: Path) -> list[dict]:
    data = json.loads(path.read_text())
    county_map = {}
    if county_path.exists():
        county_map = json.loads(county_path.read_text()).get("places", {})
    places = []
    for row in data.get("places", []):
        try:
            lat = float(row[5])
            lon = float(row[6])
        except (TypeError, ValueError, IndexError):
            continue
        county = county_map.get(row[0], {})
        places.append({
            "name": row[1],
            "region": row[2],
            "country": row[3],
            "cc": row[4],
            "lat": lat,
            "lon": lon,
            "pop": row[7] if len(row) > 7 else 0,
            "county": county.get("county"),
            "county_country": county.get("country"),
            "county_level": county.get("level"),
        })
    return places


def build_grid(places: list[dict]) -> dict[tuple[int, int], list[dict]]:
    grid: dict[tuple[int, int], list[dict]] = {}
    for place in places:
        key = (int(math.floor(place["lat"] / CELL)), int(math.floor(place["lon"] / CELL)))
        grid.setdefault(key, []).append(place)
    return grid


def distance_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    rad = math.pi / 180.0
    dlat = (lat2 - lat1) * rad
    dlon = (lon2 - lon1) * rad
    a = (math.sin(dlat / 2) ** 2
         + math.cos(lat1 * rad) * math.cos(lat2 * rad) * math.sin(dlon / 2) ** 2)
    return EARTH_KM * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def nearest(grid: dict, places: list[dict], lat: float, lon: float,
            max_ring: int = 6) -> tuple[dict | None, float | None]:
    best = None
    best_km = None
    cy = int(math.floor(lat / CELL))
    cx = int(math.floor(lon / CELL))
    for ring in range(max_ring + 1):
        for dy in range(-ring, ring + 1):
            for dx in range(-ring, ring + 1):
                if max(abs(dy), abs(dx)) != ring:
                    continue
                for place in grid.get((cy + dy, cx + dx), []):
                    km = distance_km(lat, lon, place["lat"], place["lon"])
                    if best_km is None or km < best_km:
                        best, best_km = place, km
        # Stop once the next ring cannot contain a closer place.
        if best_km is not None and best_km <= ring * CELL * 111.0:
            break
    if best is None:
        for place in places:
            km = distance_km(lat, lon, place["lat"], place["lon"])
            if best_km is None or km < best_km:
                best, best_km = place, km
    return best, best_km


def attach(props: dict, place: dict, km: float, scope: str) -> None:
    props["nearest_place"] = place["name"]
    props["nearest_region"] = place["region"]
    props["nearest_country"] = place["country"]
    props["nearest_country_code"] = place["cc"]
    props["nearest_lat"] = round(place["lat"], 4)
    props["nearest_lon"] = round(place["lon"], 4)
    props["distance_km"] = round(km, 1)
    props["location_scope"] = scope
    county_ok = km <= 100.0
    props["nearest_county"] = place.get("county") if county_ok else None
    props["nearest_county_country"] = place.get("county_country") if county_ok else None
    props["nearest_county_level"] = place.get("county_level") if county_ok else None


def enrich_wildfires(path: Path, grid: dict, places: list[dict]) -> int:
    data = json.loads(path.read_text())
    count = 0
    for feature in data.get("features", []):
        props = feature.get("properties") or {}
        lat = lon = None
        bbox = props.get("bbox")
        if isinstance(bbox, list) and len(bbox) == 4:
            try:
                lon = (float(bbox[0]) + float(bbox[2])) / 2.0
                lat = (float(bbox[1]) + float(bbox[3])) / 2.0
                props["center"] = [round(lon, 4), round(lat, 4)]
            except (TypeError, ValueError):
                lat = lon = None
        if lat is None:
            geom = feature.get("geometry") or {}
            coords = geom.get("coordinates")
            if isinstance(coords, list) and len(coords) >= 2:
                lon, lat = float(coords[0]), float(coords[1])
        if lat is None or lon is None:
            continue
        place, km = nearest(grid, places, lat, lon)
        if place is None:
            continue
        attach(props, place, km, "gdacs_bbox_centre")
        count += 1
    data["enriched_utc"] = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    data["location_note"] = (
        "nearest_place is the closest named place in the GeoNames list. "
        "nearest_county is that place's admin-2 county or district. "
        "Neither is a boundary polygon or a fire perimeter. "
        "For GDACS rows both are measured from the centre of the published box. "
        "A county is set only when the nearest named place is within 100 km; "
        "a remote fire has no county."
    )
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))
    return count


def enrich_hotspots(path: Path, grid: dict, places: list[dict]) -> int:
    data = json.loads(path.read_text())
    count = 0
    for feature in data.get("features", []):
        props = feature.get("properties") or {}
        geom = feature.get("geometry") or {}
        coords = geom.get("coordinates")
        if not isinstance(coords, list) or len(coords) < 2:
            continue
        lon, lat = float(coords[0]), float(coords[1])
        place, km = nearest(grid, places, lat, lon)
        if place is None:
            continue
        attach(props, place, km, "point")
        count += 1
    data["enriched_utc"] = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    data["location_note"] = (
        "nearest_place is the closest named place in the GeoNames list. "
        "nearest_county is that place's admin-2 county or district. "
        "Neither is a boundary polygon or a fire perimeter. "
        "A county is set only when the nearest named place is within 100 km; "
        "a remote fire has no county."
    )
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))
    return count


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--site", default=".")
    parser.add_argument("--only", choices=("wildfires", "hotspots", "all"), default="all")
    args = parser.parse_args()
    site = Path(args.site).resolve()
    places = load_places(site / "data/weather/mini.json", site / "data/weather/place-counties.json")
    grid = build_grid(places)
    print(f"places {len(places)}")
    if args.only in ("wildfires", "all"):
        n = enrich_wildfires(site / "data/globe/wildfires.json", grid, places)
        print(f"wildfires enriched {n}")
    if args.only in ("hotspots", "all"):
        n = enrich_hotspots(site / "data/globe/fire-hotspots.json", grid, places)
        print(f"hotspots enriched {n}")


if __name__ == "__main__":
    main()
