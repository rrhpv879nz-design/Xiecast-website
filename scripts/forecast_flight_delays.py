#!/usr/bin/env python3
"""Score upcoming departures for delay risk.

This is a transparent multi-factor model, not a promise. It combines:
- the airline's delay rate on the current board,
- the airport's delay rate,
- the route's delay rate,
- the time of day,
- cascade pressure from an earlier delayed flight by the same airline,
- the live aircraft state when ADS-B can see it.
"""
from collections import defaultdict
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo
import json
import math
import re

ROOT = Path(__file__).resolve().parent.parent
STATUS = ROOT / "data" / "airport-status.json"
LIVE = ROOT / "data" / "flights-uk.json"
ETA = ROOT / "data" / "flight-eta-list.json"
OUT = ROOT / "data" / "flight-forecast.json"
LONDON = ZoneInfo("Europe/London")

AIRLINES = {
    "AA": "American Airlines", "AC": "Air Canada", "AF": "Air France", "AI": "Air India",
    "AS": "Alaska Airlines", "AY": "Finnair", "BA": "British Airways", "BY": "TUI Airways",
    "DL": "Delta Air Lines", "EI": "Aer Lingus", "EJU": "easyJet", "EZ": "easyJet",
    "EZY": "easyJet", "FR": "Ryanair", "IB": "Iberia", "KL": "KLM", "LH": "Lufthansa",
    "LO": "LOT", "LS": "Jet2", "LX": "Swiss", "MH": "Malaysia Airlines", "OS": "Austrian",
    "PC": "Pegasus", "QR": "Qatar Airways", "SK": "SAS", "SN": "Brussels Airlines",
    "SQ": "Singapore Airlines", "SV": "Saudia", "TK": "Turkish Airlines", "TP": "TAP",
    "U2": "easyJet", "UA": "United Airlines", "UX": "Air Europa", "VS": "Virgin Atlantic",
    "VY": "Vueling", "W4": "Wizz Air Malta", "W6": "Wizz Air", "W9": "Wizz Air UK",
}
AIRPORT_NAMES = {"LHR": "Heathrow", "LGW": "Gatwick", "LTN": "Luton", "DUB": "Dublin", "SOU": "Southampton", "ABZ": "Aberdeen"}
FLEET_PREFIX = {
    "EZY": ("G-EZ", "G-UZ"), "EJU": ("OE-", "G-EZ"), "BAW": ("G-",), "EIN": ("EI-",),
    "RYR": ("EI-", "SP-", "9H-"), "W9": ("G-WU",), "W6": ("HA-", "9H-"), "W4": ("9H-",),
    "TOM": ("G-TU",), "VIR": ("G-V",), "DLH": ("D-A",), "AFR": ("F-",), "KLM": ("PH-",),
    "UAL": ("N",), "AAL": ("N",), "DAL": ("N",), "SWR": ("HB-",), "THY": ("TC-",),
    "QTR": ("A7-",), "UAE": ("A6-",), "SIA": ("9V-",), "CPA": ("B-",), "QFA": ("VH-",),
    "ACA": ("C-",), "JBU": ("N",), "EXS": ("G-", "G-JZ"), "LOG": ("G-",),
    "BA": ("G-",), "EZ": ("G-EZ", "G-UZ"), "U2": ("G-EZ", "G-UZ"), "FR": ("EI-", "SP-", "9H-"),
    "EI": ("EI-",), "VS": ("G-V",), "AA": ("N",), "UA": ("N",), "DL": ("N",), "AF": ("F-",),
    "KL": ("PH-",), "LH": ("D-A",), "LX": ("HB-",), "OS": ("OE-",), "SN": ("OO-",),
    "TP": ("CS-",), "TK": ("TC-",), "QR": ("A7-",), "EK": ("A6-",), "SQ": ("9V-",),
    "CX": ("B-",), "QF": ("VH-",), "AC": ("C-",), "B6": ("N",), "LS": ("G-",), "BY": ("G-",),
}


def clamp(value, low, high):
    return max(low, min(high, value))


def parse_local(value):
    try:
        return datetime.fromisoformat(value)
    except (TypeError, ValueError):
        return None


def parse_clock(value):
    try:
        return datetime.strptime(value, "%H:%M")
    except (TypeError, ValueError):
        return None


def prefix(flight):
    value = (flight.get("flight_id") or "").upper()
    for code in sorted(AIRLINES, key=len, reverse=True):
        if value.startswith(code):
            return code
    return value[:2] or "??"


def airline_name(flight):
    if flight.get("airline"):
        return flight["airline"]
    code = prefix(flight)
    return AIRLINES.get(code, code)


def airline_key(flight):
    if flight.get("airline"):
        return flight["airline"]
    return prefix(flight)


def tail_label(flight):
    registration = (flight.get("registration") or "").strip().upper()
    if registration:
        return registration, "known"
    prefixes = FLEET_PREFIX.get(prefix(flight))
    if prefixes:
        return "fleet " + "/".join(prefixes), "fleet"
    return "not visible", "unknown"


def observed_late(flight, now):
    scheduled = parse_local(flight.get("scheduled_local"))
    if not scheduled:
        return None
    status = flight.get("status_class")
    if status == "cancelled":
        return 1
    if status == "delayed":
        delay = flight.get("delay_minutes")
        if delay is None:
            clock = parse_clock(flight.get("status_time_local"))
            if clock:
                delay = (clock - scheduled).total_seconds() / 60
        return 1 if delay and delay >= 15 else 0
    if status == "departed":
        clock = parse_clock(flight.get("status_time_local"))
        if clock:
            delay = (clock - scheduled).total_seconds() / 60
            return 1 if delay >= 15 else 0
        return 0
    return None


def rates(rows):
    if not rows:
        return {"n": 0, "late": 0, "rate": 0.12, "avg_delay": 0}
    late = sum(1 for row in rows if row["late"])
    delays = [row["delay"] for row in rows if row["delay"] is not None and row["delay"] > 0]
    return {
        "n": len(rows),
        "late": late,
        "rate": late / len(rows),
        "avg_delay": sum(delays) / len(delays) if delays else 0,
    }


def smoothed_rate(stat):
    # Small samples should not produce a 100% certainty from one flight.
    return (stat["late"] + 0.15 * 8) / (stat["n"] + 8)


def main() -> int:
    status = json.loads(STATUS.read_text())
    now = datetime.now(LONDON).replace(tzinfo=None)
    live = { (a.get("callsign") or "").strip().upper(): a for a in json.loads(LIVE.read_text()).get("aircraft", []) if a.get("callsign") }
    eta = { (a.get("callsign") or "").strip().upper(): a for a in json.loads(ETA.read_text()).get("aircraft", []) if a.get("callsign") }

    observed = []
    for flight in status.get("flights", []):
        scheduled = parse_local(flight.get("scheduled_local"))
        if not scheduled:
            continue
        late = observed_late(flight, now)
        delay = flight.get("delay_minutes")
        if delay is None and flight.get("status_class") == "departed":
            clock = parse_clock(flight.get("status_time_local"))
            if clock:
                delay = int(round((clock - scheduled).total_seconds() / 60))
        if late is not None:
            observed.append({
                "flight": flight,
                "scheduled": scheduled,
                "late": late,
                "delay": delay,
                "airline": airline_key(flight),
                "airport": flight.get("airport"),
                "route": flight.get("destination"),
                "registration": (flight.get("registration") or "").strip().upper(),
            })

    by_airline = defaultdict(list)
    by_airport = defaultdict(list)
    by_route = defaultdict(list)
    by_destination = defaultdict(list)
    for row in observed:
        by_airline[row["airline"]].append(row)
        by_airport[row["airport"]].append(row)
        by_route[(row["airline"], row["route"])].append(row)
        by_destination[row["route"]].append(row)
    airline_stats = {key: rates(rows) for key, rows in by_airline.items()}
    airport_stats = {key: rates(rows) for key, rows in by_airport.items()}
    route_stats = {key: rates(rows) for key, rows in by_route.items()}
    destination_stats = {key: rates(rows) for key, rows in by_destination.items()}
    global_stats = rates(observed)

    # Earlier delayed flights by airline, used for the cascade score.
    delayed_by_airline = defaultdict(list)
    delayed_by_tail = defaultdict(list)
    for row in observed:
        if row["late"] and row["delay"] and row["delay"] > 0:
            delayed_by_airline[row["airline"]].append(row)
            if row["registration"]:
                delayed_by_tail[row["registration"]].append(row)

    future = []
    for flight in status.get("flights", []):
        scheduled = parse_local(flight.get("scheduled_local"))
        if not scheduled or scheduled <= now + timedelta(minutes=5) or scheduled > now + timedelta(hours=12):
            continue
        if flight.get("status_class") in ("delayed", "cancelled", "departed"):
            continue
        key = airline_key(flight)
        airport = flight.get("airport")
        route = flight.get("destination")
        airline_stat = airline_stats.get(key, global_stats)
        airport_stat = airport_stats.get(airport, global_stats)
        route_stat = route_stats.get((key, route))
        route_label = "route"
        if not route_stat or route_stat["n"] < 2:
            route_stat = destination_stats.get(route)
            route_label = "destination"
            if not route_stat:
                route_stat = global_stats
                route_label = "network"

        # Cascade: a known tail is stronger evidence; otherwise use the airline.
        cascade = 0.0
        cascade_from = None
        cascade_minutes = 0
        cascade_kind = None
        registration = (flight.get("registration") or "").strip().upper()
        for row in delayed_by_tail.get(registration, []) if registration else []:
            gap = (scheduled - row["scheduled"]).total_seconds() / 60
            if 0 < gap <= 240:
                contribution = (row["delay"] / 60.0) * math.exp(-gap / 120.0) * 1.25
                if contribution > cascade:
                    cascade = contribution
                    cascade_from = row["flight"].get("flight_id")
                    cascade_minutes = row["delay"]
                    cascade_kind = "tail"
        for row in delayed_by_airline.get(key, []):
            gap = (scheduled - row["scheduled"]).total_seconds() / 60
            if 0 < gap <= 240:
                contribution = (row["delay"] / 60.0) * math.exp(-gap / 120.0)
                if contribution > cascade:
                    cascade = contribution
                    cascade_from = row["flight"].get("flight_id")
                    cascade_minutes = row["delay"]
                    cascade_kind = "airline"

        # Live aircraft pressure. The callsign must already be in the snapshot.
        callsign = (flight.get("icao") or flight.get("flight_id") or "").upper()
        live_contact = live.get(callsign)
        live_pressure = 0.0
        live_note = None
        if live_contact:
            minutes_until = (scheduled - now).total_seconds() / 60
            if live_contact.get("alt_ft") == "ground" and minutes_until <= 120:
                live_pressure = 0.32 if minutes_until <= 45 else 0.18
                live_note = "aircraft is on the ground"
            elif isinstance(live_contact.get("alt_ft"), int):
                live_eta = eta.get(callsign, {}).get("eta_utc")
                if live_eta:
                    try:
                        eta_dt = datetime.fromisoformat(live_eta.replace("Z", "+00:00")).astimezone(LONDON).replace(tzinfo=None)
                        if eta_dt > scheduled:
                            live_pressure = 0.28
                            live_note = "aircraft is still airborne"
                        else:
                            live_pressure = -0.04
                    except ValueError:
                        pass

        hour = scheduled.hour + scheduled.minute / 60
        time_pressure = clamp((hour - 7) / 13, 0, 1) * 0.18
        score = (
            0.06
            + 0.30 * smoothed_rate(airline_stat)
            + 0.15 * smoothed_rate(airport_stat)
            + 0.12 * smoothed_rate(route_stat)
            + 0.20 * clamp(cascade, 0, 1.0)
            + time_pressure
            + live_pressure
        )
        score = clamp(score, 0.02, 0.94)
        expected_delay = int(round(5 + score * 55))
        if score >= 0.40:
            label = "high"
        elif score >= 0.30:
            label = "medium"
        else:
            label = "low"
        confidence = "high" if airline_stat["n"] >= 15 and route_stat["n"] >= 3 else "medium" if airline_stat["n"] >= 5 else "low"
        factors = []
        if airline_stat["n"]:
            factors.append(f"airline {airline_stat['late']}/{airline_stat['n']} late")
        if airport_stat["n"]:
            factors.append(f"airport {airport_stat['late']}/{airport_stat['n']} late")
        if route_stat["n"]:
            factors.append(f"{route_label} {route_stat['late']}/{route_stat['n']} late")
        if cascade_from:
            factors.append(f"{cascade_kind} cascade from {cascade_from} ({cascade_minutes} min)")
        if live_note:
            factors.append(live_note)
        factors.append(f"time pressure {int(time_pressure * 100)}%")
        future.append({
            "airport": airport,
            "airport_name": AIRPORT_NAMES.get(airport, airport),
            "flight_id": flight.get("flight_id"),
            "airline": airline_name(flight),
            "destination": route,
            "destination_name": flight.get("destination_name"),
            "scheduled_local": flight.get("scheduled_local"),
            "scheduled_utc": flight.get("scheduled_utc"),
            "minutes_until": int((scheduled - now).total_seconds() / 60),
            "risk_score": round(score * 100),
            "risk_label": label,
            "expected_delay_min": expected_delay,
            "confidence": confidence,
            "factors": factors,
            "cascade_from": cascade_from,
            "cascade_minutes": cascade_minutes,
            "cascade_kind": cascade_kind,
            "registration": registration or None,
            "tail_label": tail_label(flight)[0],
            "tail_confidence": tail_label(flight)[1],
            "live_callsign": callsign if live_contact else None,
            "route_sample": route_stat["n"],
            "regular_route": route_stat["n"] >= 2,
        })

    future.sort(key=lambda x: (-x["risk_score"], x["scheduled_local"]))
    counts = {
        "future": len(future),
        "high": sum(1 for x in future if x["risk_label"] == "high"),
        "medium": sum(1 for x in future if x["risk_label"] == "medium"),
        "low": sum(1 for x in future if x["risk_label"] == "low"),
        "observed": len(observed),
        "tail_known": sum(1 for x in future if x["tail_confidence"] == "known"),
    }
    OUT.write_text(json.dumps({
        "generated_utc": now.astimezone(ZoneInfo("UTC")).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "model": "cascade-v1",
        "note": "Risk score is a transparent estimate from current airport-board delays, earlier-flight cascade, time of day and live ADS-B state. It is not an official delay prediction.",
        "counts": counts,
        "airline_stats": {k: {"n": v["n"], "late": v["late"], "rate": round(v["rate"] * 100)} for k, v in sorted(airline_stats.items())},
        "airport_stats": {k: {"n": v["n"], "late": v["late"], "rate": round(v["rate"] * 100)} for k, v in sorted(airport_stats.items())},
        "flights": future,
    }, indent=2, ensure_ascii=False) + "\n")
    print(f"wrote {OUT.relative_to(ROOT)} with {len(future)} future departures, {counts['high']} high risk")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
