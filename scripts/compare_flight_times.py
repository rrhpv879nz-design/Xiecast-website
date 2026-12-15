#!/usr/bin/env python3
"""Measure our evidence timestamp against the airport's first status timestamp."""
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo
import argparse
import json

ROOT = Path(__file__).resolve().parent.parent
STATUS = ROOT / "data" / "airport-status.json"
ALERTS = ROOT / "data" / "flight-alerts.json"
PREDICTIONS = ROOT / "data" / "flight-predictions.json"
OUT = ROOT / "data" / "flight-time-comparison.json"
LONDON = ZoneInfo("Europe/London")
NOTE = (
    "Positive lead means our timestamp was earlier than the airport's first "
    "delayed or cancelled status. This is a measurement, not a guarantee."
)


def parse(value):
    if not value:
        return None
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def parse_local(value):
    if not value:
        return None
    parsed = datetime.fromisoformat(value)
    return parsed.replace(tzinfo=LONDON) if parsed.tzinfo is None else parsed


def iso(value):
    return value.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def minutes_between(earlier, later):
    if not earlier or not later:
        return None
    return int(round((later - earlier).total_seconds() / 60))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--status", type=Path, default=STATUS)
    parser.add_argument("--alerts", type=Path, default=ALERTS)
    parser.add_argument("--predictions", type=Path, default=PREDICTIONS)
    parser.add_argument("--out", type=Path, default=OUT)
    args = parser.parse_args()

    status = json.loads(args.status.read_text()) if args.status.exists() else {}
    alerts = json.loads(args.alerts.read_text()).get("alerts", []) if args.alerts.exists() else []
    predictions = json.loads(args.predictions.read_text()).get("predictions", []) if args.predictions.exists() else []
    alerts_by_callsign = {(a.get("callsign") or "").upper(): a for a in alerts if a.get("callsign")}
    predictions_by_callsign = {(p.get("callsign") or "").upper(): p for p in predictions if p.get("callsign")}

    samples = []
    for flight in status.get("flights", []):
        if flight.get("status_class") not in ("delayed", "cancelled"):
            continue
        callsign = (flight.get("icao") or flight.get("flight_id") or "").upper()
        official = parse(flight.get("status_first_seen_utc"))
        scheduled = parse_local(flight.get("scheduled_local"))
        alert = alerts_by_callsign.get(callsign)
        prediction = predictions_by_callsign.get(callsign)
        adsb_seen = parse(alert.get("first_seen_utc")) if alert else None
        predicted_seen = parse(prediction.get("predicted_utc")) if prediction else None
        samples.append({
            "airport": flight.get("airport"),
            "flight_id": flight.get("flight_id"),
            "callsign": callsign,
            "scheduled_local": flight.get("scheduled_local"),
            "official_status": flight.get("status"),
            "official_status_class": flight.get("status_class"),
            "official_status_time_local": flight.get("status_time_local"),
            "official_delay_minutes": flight.get("delay_minutes"),
            "official_first_seen_utc": iso(official) if official else None,
            "official_announced_minutes_before_scheduled": minutes_between(official, scheduled),
            "adsb_alert_kind": alert.get("kind") if alert else None,
            "adsb_first_seen_utc": iso(adsb_seen) if adsb_seen else None,
            "adsb_lead_minutes": minutes_between(adsb_seen, official),
            "prediction_first_seen_utc": iso(predicted_seen) if predicted_seen else None,
            "prediction_lead_minutes": minutes_between(predicted_seen, official),
        })

    adsb_leads = [s["adsb_lead_minutes"] for s in samples if s["adsb_lead_minutes"] is not None]
    prediction_leads = [s["prediction_lead_minutes"] for s in samples if s["prediction_lead_minutes"] is not None]
    summary = {
        "official_delayed_or_cancelled": len(samples),
        "matched_adsb_alerts": len(adsb_leads),
        "matched_predictions": len(prediction_leads),
        "adsb_lead_minutes": adsb_leads,
        "prediction_lead_minutes": prediction_leads,
    }
    args.out.write_text(json.dumps({
        "generated_utc": iso(datetime.now(timezone.utc)),
        "source": "airport status history vs ADS-B alerts and predictions",
        "note": NOTE,
        "summary": summary,
        "samples": samples,
    }, indent=2) + "\n")
    print(f"official disruptions={len(samples)} adsb_matches={len(adsb_leads)} prediction_matches={len(prediction_leads)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
