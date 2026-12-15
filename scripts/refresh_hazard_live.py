#!/usr/bin/env python3
"""Write the official-feed snapshot used by the live hazard panel.

The panel also polls the same feeds in the browser every 60 seconds. This
snapshot is the server-side fallback and the audit trail.
"""
from __future__ import annotations

import datetime as dt
import json
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "hazard-live.json"
USGS = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_hour.geojson"
EONET = "https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=30"
HEADERS = {"User-Agent": "XieCast hazard reader (https://xiecast.com)"}


def fetch_json(url: str):
    request = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(request, timeout=25) as response:
        return json.loads(response.read().decode("utf-8"))


def iso_millis(value):
    try:
        return dt.datetime.fromtimestamp(int(value) / 1000, dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
    except (TypeError, ValueError, OSError):
        return ""


def usgs_rows(payload):
    rows = []
    for feature in payload.get("features", []):
        props = feature.get("properties") or {}
        geometry = feature.get("geometry") or {}
        coords = geometry.get("coordinates") or []
        magnitude = props.get("mag")
        if magnitude is None:
            continue
        rows.append({
            "magnitude": magnitude,
            "place": props.get("place") or "unknown place",
            "time_utc": iso_millis(props.get("time")),
            "url": props.get("url") or "https://earthquake.usgs.gov/earthquakes/map/",
            "depth_km": coords[2] if len(coords) > 2 else None,
        })
    rows.sort(key=lambda row: (row["time_utc"], row["magnitude"]), reverse=True)
    return rows


def eonet_rows(payload):
    rows = []
    for event in payload.get("events", []):
        categories = event.get("categories") or [{}]
        sources = event.get("sources") or [{}]
        geometry = event.get("geometry") or []
        latest = geometry[-1] if geometry else {}
        coords = latest.get("coordinates") or []
        rows.append({
            "title": event.get("title") or "Untitled event",
            "category": categories[0].get("title") or "Natural event",
            "date_utc": latest.get("date") or event.get("closed") or "",
            "url": sources[0].get("url") or "https://eonet.gsfc.nasa.gov/",
            "latitude": coords[1] if len(coords) > 1 else None,
            "longitude": coords[0] if len(coords) > 0 else None,
        })
    rows.sort(key=lambda row: row["date_utc"], reverse=True)
    return rows


def main():
    errors = []
    earthquakes = []
    events = []
    try:
        earthquakes = usgs_rows(fetch_json(USGS))
    except Exception as exc:  # network and feed-shape errors both mean unknown, not quiet
        errors.append(f"USGS: {type(exc).__name__}: {exc}")
    try:
        events = eonet_rows(fetch_json(EONET))
    except Exception as exc:
        errors.append(f"NASA EONET: {type(exc).__name__}: {exc}")

    strong = [row for row in earthquakes if isinstance(row.get("magnitude"), (int, float)) and row["magnitude"] >= 4.5]
    payload = {
        "status": "ok" if not errors else ("partial" if earthquakes or events else "unavailable"),
        "generated_utc": dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        "sources": ["USGS", "NASA EONET"],
        "counts": {
            "earthquakes_last_hour": len(earthquakes),
            "earthquakes_m45_last_hour": len(strong),
            "nasa_open_events": len(events),
        },
        "earthquakes": earthquakes[:15],
        "nasa_events": events[:10],
        "errors": errors,
        "limits": ("Official feeds can lag and can miss a local event. This is a feed reader, "
                   "not a warning service. A browser alert is a prompt to check the official "
                   "agency, never a replacement for it."),
    }
    OUT.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"{OUT} written: {payload['status']}, {len(earthquakes)} quakes, {len(events)} events")
    return 0 if payload["status"] in ("ok", "partial") else 1


if __name__ == "__main__":
    raise SystemExit(main())
