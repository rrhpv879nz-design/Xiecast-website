#!/usr/bin/env python3
"""Compare two ADS-B snapshots and emit possible disruption evidence.

This does not claim a flight is officially delayed or cancelled. It records
observable state changes (grounded after flight, low/slow, returned to takeoff)
so a person or a later official feed can verify them.
"""
from datetime import datetime, timezone
from pathlib import Path
import argparse
import json
import math
import re

ROOT = Path(__file__).resolve().parent.parent
SNAPSHOT = ROOT / "data" / "flights-uk.json"
STATE = ROOT / "data" / "flight-state.json"
OUT = ROOT / "data" / "flight-alerts.json"
AIRLINE_CALLSIGN = re.compile(r"^[A-Z]{2,3}\d")
NOTE = (
    "Possible disruption evidence from two ADS-B snapshots. Not an official "
    "delay, cancellation or gate status. Verify with the airline or airport."
)


def parse_time(value):
    if not value:
        return None
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def iso(value):
    return value.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def distance_km(lat1, lon1, lat2, lon2):
    radius = 6371.0
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = (math.sin(dlat / 2) ** 2 +
         math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) *
         math.sin(dlon / 2) ** 2)
    return 2 * radius * math.asin(math.sqrt(a))


def is_ground(aircraft):
    return aircraft.get("alt_ft") == "ground" or aircraft.get("alt_ft") == 0


def load_json(path, default):
    if not path.exists():
        return default
    return json.loads(path.read_text())


def build_alerts(snapshot, previous_state, now):
    previous = previous_state.get("aircraft", {})
    current = {}
    alerts = []
    previous_alerts = {a["id"]: a for a in snapshot.get("previous_alerts", [])}

    for aircraft in snapshot.get("aircraft", []):
        hex_code = aircraft.get("hex")
        if not hex_code:
            continue
        ground = is_ground(aircraft)
        old = previous.get(hex_code, {})
        lat, lon = aircraft.get("lat"), aircraft.get("lon")

        same_ground_spot = (
            ground and old.get("ground") and old.get("lat") is not None and
            lat is not None and distance_km(lat, lon, old["lat"], old["lon"]) < 2.0
        )
        ground_since = parse_time(old.get("ground_since_utc")) if same_ground_spot else None
        if ground and ground_since is None:
            ground_since = now

        airborne_since = None
        if not ground:
            if old.get("airborne") and old.get("airborne_since_utc"):
                airborne_since = parse_time(old["airborne_since_utc"])
            else:
                airborne_since = now

        takeoff_lat = old.get("takeoff_lat")
        takeoff_lon = old.get("takeoff_lon")
        if old.get("ground") and not ground:
            takeoff_lat, takeoff_lon = old.get("lat"), old.get("lon")
        elif takeoff_lat is None and old.get("airborne"):
            takeoff_lat, takeoff_lon = old.get("takeoff_lat"), old.get("takeoff_lon")

        current[hex_code] = {
            "callsign": aircraft.get("callsign"),
            "lat": lat,
            "lon": lon,
            "alt_ft": aircraft.get("alt_ft"),
            "ground": ground,
            "ground_since_utc": iso(ground_since) if ground_since else None,
            "airborne_since_utc": iso(airborne_since) if airborne_since else None,
            "last_airborne_utc": old.get("last_airborne_utc") if ground else iso(now),
            "takeoff_lat": takeoff_lat,
            "takeoff_lon": takeoff_lon,
            "last_seen_utc": iso(now),
        }

        callsign = (aircraft.get("callsign") or "").strip()
        if not AIRLINE_CALLSIGN.match(callsign):
            continue

        evidence = {
            "hex": hex_code,
            "callsign": callsign,
            "registration": aircraft.get("registration"),
            "alt_ft": aircraft.get("alt_ft"),
            "ground_speed_kts": aircraft.get("ground_speed_kts"),
            "lat": lat,
            "lon": lon,
        }

        if ground and old.get("last_airborne_utc") and ground_since:
            minutes = int((now - ground_since).total_seconds() / 60)
            if minutes >= 20:
                alert_id = "grounded-" + hex_code
                alerts.append({
                    "id": alert_id,
                    "kind": "possible_ground_delay",
                    "callsign": callsign,
                    "hex": hex_code,
                    "message": f"On the ground for {minutes} minutes after being airborne. Possible delay or cancellation risk.",
                    "confidence": "medium",
                    "first_seen_utc": previous_alerts.get(alert_id, {}).get("first_seen_utc", iso(ground_since)),
                    "last_seen_utc": iso(now),
                    "evidence": evidence,
                    "verify_url": "https://www.google.com/search?q=" + callsign + "+flight+status",
                })

        if ground and takeoff_lat is not None and lat is not None and distance_km(lat, lon, takeoff_lat, takeoff_lon) < 5.0:
            if old.get("airborne"):
                alert_id = "returned-" + hex_code
                alerts.append({
                    "id": alert_id,
                    "kind": "possible_return",
                    "callsign": callsign,
                    "hex": hex_code,
                    "message": "Returned to its takeoff airport. Possible cancellation or technical issue.",
                    "confidence": "low",
                    "first_seen_utc": previous_alerts.get(alert_id, {}).get("first_seen_utc", iso(now)),
                    "last_seen_utc": iso(now),
                    "evidence": evidence,
                    "verify_url": "https://www.google.com/search?q=" + callsign + "+flight+status",
                })

        if not ground and airborne_since and aircraft.get("alt_ft") is not None:
            altitude = aircraft.get("alt_ft")
            speed = aircraft.get("ground_speed_kts") or 0
            minutes = int((now - airborne_since).total_seconds() / 60)
            if altitude < 6000 and speed < 180 and minutes >= 8:
                alert_id = "holding-" + hex_code
                alerts.append({
                    "id": alert_id,
                    "kind": "possible_holding",
                    "callsign": callsign,
                    "hex": hex_code,
                    "message": f"Low and slow for {minutes} minutes. Possible holding or approach; verify the arrival time.",
                    "confidence": "low",
                    "first_seen_utc": previous_alerts.get(alert_id, {}).get("first_seen_utc", iso(airborne_since)),
                    "last_seen_utc": iso(now),
                    "evidence": evidence,
                    "verify_url": "https://www.google.com/search?q=" + callsign + "+flight+status",
                })

    return current, alerts


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--snapshot", type=Path, default=SNAPSHOT)
    parser.add_argument("--state", type=Path, default=STATE)
    parser.add_argument("--out", type=Path, default=OUT)
    args = parser.parse_args()

    snapshot = load_json(args.snapshot, {})
    previous_state = load_json(args.state, {})
    previous_alerts = load_json(args.out, {}).get("alerts", [])
    snapshot["previous_alerts"] = previous_alerts
    now = datetime.now(timezone.utc)
    current, alerts = build_alerts(snapshot, previous_state, now)

    args.state.parent.mkdir(parents=True, exist_ok=True)
    args.state.write_text(json.dumps({
        "generated_utc": iso(now),
        "aircraft": current,
    }, indent=2) + "\n")
    args.out.write_text(json.dumps({
        "generated_utc": iso(now),
        "source": "ADS-B state comparison",
        "note": NOTE,
        "alerts": alerts,
    }, indent=2) + "\n")
    print(f"wrote {len(alerts)} possible disruption alerts from {len(current)} aircraft")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
