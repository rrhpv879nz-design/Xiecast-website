#!/usr/bin/env python3
"""Build the UK/Ireland aircraft snapshot from several ADS-B receiver points."""
from datetime import datetime, timezone
from pathlib import Path
import json
import time
import urllib.error
import urllib.request

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "flights-uk.json"
POINTS = [
    (51.5, -0.5),  # London / south-east
    (53.5, -6.0),  # Ireland
    (55.0, -4.0),  # Scotland
    (57.5, -4.0),  # northern Scotland
    (50.0, -5.0),  # south-west approaches
    (54.0, 0.0),   # North Sea
]
RADIUS_NM = 250
BBOX = (49.0, 61.5, -11.5, 2.5)  # south, north, west, east
HEADERS = {"User-Agent": "XieCast flight board (contact: hello@xiecast.com)"}


def fetch(lat: float, lon: float) -> list[dict]:
    url = f"https://api.adsb.lol/v2/point/{lat}/{lon}/{RADIUS_NM}"
    for attempt in range(3):
        request = urllib.request.Request(url, headers=HEADERS)
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                return json.load(response).get("ac") or []
        except urllib.error.HTTPError as exc:
            if exc.code in (429, 500, 502, 503, 504) and attempt < 2:
                time.sleep(3 * (attempt + 1))
                continue
            raise
    return []


def inside(lat: float, lon: float) -> bool:
    south, north, west, east = BBOX
    return south <= lat <= north and west <= lon <= east


def clean(value):
    if isinstance(value, str):
        return value.strip()
    return value


def convert(contact: dict) -> dict | None:
    lat, lon = contact.get("lat"), contact.get("lon")
    if lat is None or lon is None or not inside(lat, lon):
        return None
    altitude = contact.get("alt_baro")
    if altitude == "ground":
        altitude = "ground"
    elif isinstance(altitude, (int, float)):
        altitude = int(altitude)
    else:
        altitude = None
    return {
        "hex": contact.get("hex"),
        "callsign": clean(contact.get("flight")),
        "registration": contact.get("r"),
        "type": contact.get("t"),
        "description": contact.get("desc") or "",
        "alt_ft": altitude,
        "ground_speed_kts": contact.get("gs"),
        "track_deg": contact.get("track"),
        "squawk": contact.get("squawk"),
        "region": "UK & Ireland",
        "seen_pos_s": contact.get("seen_pos"),
        "lat": lat,
        "lon": lon,
    }


def main() -> int:
    contacts: dict[str, dict] = {}
    for lat, lon in POINTS:
        try:
            for contact in fetch(lat, lon):
                converted = convert(contact)
                if converted and converted["hex"]:
                    contacts[converted["hex"]] = converted
        except Exception as exc:
            print(f"point {lat},{lon}: {exc}")
        time.sleep(0.5)
    aircraft = sorted(
        contacts.values(),
        key=lambda item: item.get("alt_ft") if isinstance(item.get("alt_ft"), int) else -1,
        reverse=True,
    )
    if len(aircraft) < 50:
        print(f"refusing to write only {len(aircraft)} aircraft; feed likely failed")
        return 1
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({
        "generated_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source": "adsb.lol",
        "coverage": "UK & Ireland bounding box, six receiver points",
        "aircraft": aircraft,
    }, indent=2, ensure_ascii=False) + "\n")
    print(f"wrote {OUT.relative_to(ROOT)} with {len(aircraft)} aircraft")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
