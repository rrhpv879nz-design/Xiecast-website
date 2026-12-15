#!/usr/bin/env python3
"""Flag departures whose aircraft is still on the ground after scheduled time.

This is a prediction, not an official status. It exists so its timestamp can be
compared with the airport's first delayed/cancelled status later.
"""
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo
import argparse
import json

ROOT = Path(__file__).resolve().parent.parent
STATUS = ROOT / "data" / "airport-status.json"
FLIGHTS = ROOT / "data" / "flights-uk.json"
STATE = ROOT / "data" / "flight-predictions-state.json"
OUT = ROOT / "data" / "flight-predictions.json"
HISTORY = ROOT / "data" / "flight-predictions-history.jsonl"
LONDON = ZoneInfo("Europe/London")
NOTE = (
    "Prediction from the aircraft still being on the ground after its scheduled "
    "departure. Not an official delay. It is stored so the lead time can be measured."
)


def iso(value):
    return value.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def parse_local(value):
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(value)
    except ValueError:
        return None
    return parsed.replace(tzinfo=LONDON) if parsed.tzinfo is None else parsed


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--status", type=Path, default=STATUS)
    parser.add_argument("--flights", type=Path, default=FLIGHTS)
    parser.add_argument("--state", type=Path, default=STATE)
    parser.add_argument("--out", type=Path, default=OUT)
    args = parser.parse_args()

    status = json.loads(args.status.read_text()) if args.status.exists() else {}
    flights = json.loads(args.flights.read_text()) if args.flights.exists() else {}
    state = json.loads(args.state.read_text()) if args.state.exists() else {"predictions": {}}
    previous = state.get("predictions", {})
    by_callsign = {}
    for aircraft in flights.get("aircraft", []):
        callsign = (aircraft.get("callsign") or "").strip().upper()
        if callsign:
            by_callsign[callsign] = aircraft

    now = datetime.now(LONDON)
    current = {}
    predictions = []
    changes = []
    for flight in status.get("flights", []):
        if flight.get("status_class") in ("delayed", "cancelled", "departed"):
            continue
        scheduled = parse_local(flight.get("scheduled_local"))
        if not scheduled or scheduled > now:
            continue
        late_minutes = int((now - scheduled).total_seconds() / 60)
        if late_minutes > 90:
            continue
        callsign = (flight.get("icao") or flight.get("flight_id") or "").strip().upper()
        aircraft = by_callsign.get(callsign)
        if not aircraft:
            continue
        if not (aircraft.get("alt_ft") == "ground" or aircraft.get("alt_ft") == 0):
            continue
        key = "|".join(str(flight.get(k) or "") for k in ("airport", "flight_id", "scheduled_local"))
        old = previous.get(key)
        prediction = {
            "id": key,
            "airport": flight.get("airport"),
            "flight_id": flight.get("flight_id"),
            "callsign": callsign,
            "scheduled_local": flight.get("scheduled_local"),
            "predicted_utc": old.get("predicted_utc") if old else iso(datetime.now(timezone.utc)),
            "late_minutes": late_minutes,
            "message": f"Aircraft is still on the ground {late_minutes} minutes after scheduled departure.",
            "confidence": "medium" if late_minutes >= 15 else "low",
            "official_status_at_prediction": flight.get("status"),
            "terminal": flight.get("terminal"),
            "gate": flight.get("gate"),
            "evidence": {
                "callsign": callsign,
                "hex": aircraft.get("hex"),
                "registration": aircraft.get("registration"),
                "alt_ft": aircraft.get("alt_ft"),
                "lat": aircraft.get("lat"),
                "lon": aircraft.get("lon"),
            },
        }
        current[key] = prediction
        predictions.append(prediction)
        if not old:
            changes.append({"observed_utc": prediction["predicted_utc"], **prediction})

    args.state.write_text(json.dumps({"generated_utc": iso(datetime.now(timezone.utc)), "predictions": current}, indent=2) + "\n")
    args.out.write_text(json.dumps({
        "generated_utc": iso(datetime.now(timezone.utc)),
        "source": "ADS-B ground state compared with official scheduled departure",
        "note": NOTE,
        "count": len(predictions),
        "predictions": predictions,
    }, indent=2) + "\n")
    if changes:
        with HISTORY.open("a") as handle:
            for change in changes:
                handle.write(json.dumps(change) + "\n")
    print(f"wrote {len(predictions)} possible departure-delay predictions")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
