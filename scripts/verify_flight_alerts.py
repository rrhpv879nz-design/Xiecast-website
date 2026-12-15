#!/usr/bin/env python3
"""Match possible ADS-B disruptions to the official airport board.

ADS-B can show a return to stand, a long ground hold or a diversion. It cannot
show an airline cancellation. This script therefore records the official check
next to the evidence and never upgrades an ADS-B guess to a cancellation.
"""
from __future__ import annotations

import datetime as dt
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
ALERTS = DATA / "flight-alerts.json"
BOARD = DATA / "airport-status-summary.json"
OUT = DATA / "flight-verifications.json"


def now() -> str:
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def norm(value) -> str:
    return re.sub(r"[^A-Z0-9]", "", str(value or "").upper())


def suffix(value) -> str:
    digits = re.sub(r"\D", "", str(value or ""))
    return digits[-4:] if len(digits) >= 4 else digits


def main() -> int:
    alerts = json.loads(ALERTS.read_text()).get("alerts", []) if ALERTS.exists() else []
    board = json.loads(BOARD.read_text()).get("flights", []) if BOARD.exists() else []
    by_exact = {}
    by_suffix = {}
    for row in board:
        for key in (row.get("flight_id"), row.get("icao")):
            if key:
                by_exact[norm(key)] = row
        for key in (row.get("flight_id"), row.get("icao")):
            if suffix(key):
                by_suffix.setdefault(suffix(key), []).append(row)

    checks = []
    for alert in alerts:
        callsign = alert.get("callsign")
        official = by_exact.get(norm(callsign))
        if official is None and suffix(callsign):
            matches = by_suffix.get(suffix(callsign), [])
            if len(matches) == 1:
                official = matches[0]
        if official is None:
            status = "unverified"
            label = "No matching flight on the connected official boards."
        elif official.get("status_class") == "cancelled":
            status = "official_cancelled"
            label = "Official board says cancelled: " + str(official.get("status") or "")
        elif official.get("status_class") == "delayed":
            status = "official_delayed"
            label = "Official board says delayed: " + str(official.get("status") or "")
        else:
            status = "official_on_time"
            label = "Official board does not show a delay or cancellation."
        checks.append({
            "alert_id": alert.get("id"),
            "callsign": callsign,
            "adsb_kind": alert.get("kind"),
            "adsb_confidence": alert.get("confidence"),
            "official_status": status,
            "official_label": label,
            "official_airport": official.get("airport") if official else None,
            "official_flight_id": official.get("flight_id") if official else None,
            "official_source_url": official.get("source_url") if official else None,
            "official_status_first_seen_utc": official.get("status_first_seen_utc") if official else None,
            "checked_utc": now(),
        })

    payload = {
        "generated_utc": now(),
        "source": "ADS-B evidence plus official airport departure boards",
        "note": "An ADS-B alert is evidence, not a cancellation. Only the official board can confirm a cancellation.",
        "counts": {
            "alerts": len(checks),
            "verified": sum(1 for c in checks if c["official_status"] != "unverified"),
            "official_cancelled": sum(1 for c in checks if c["official_status"] == "official_cancelled"),
            "official_delayed": sum(1 for c in checks if c["official_status"] == "official_delayed"),
            "unverified": sum(1 for c in checks if c["official_status"] == "unverified"),
        },
        "checks": checks,
    }
    OUT.write_text(json.dumps(payload, indent=2) + "\n")
    print(f"wrote {OUT.relative_to(ROOT)}: {len(checks)} alerts, {payload['counts']['verified']} matched official board")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
