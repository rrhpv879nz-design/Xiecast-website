#!/usr/bin/env python3
"""Group the live sky and the airport boards into one airport view.

Reads the official boards, the airborne route/ETA list and the ADS-B snapshot.
Writes data/airport-traffic.json for flight-airports.html.
"""
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
import json
import math

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
OUT = DATA / "airport-traffic.json"

AIRPORTS = {
    "LHR": ("Heathrow", 51.4700, -0.4543),
    "LGW": ("Gatwick", 51.1481, -0.1903),
    "LTN": ("Luton", 51.8747, -0.3683),
    "DUB": ("Dublin", 53.4213, -6.2701),
    "SOU": ("Southampton", 50.9503, -1.3568),
    "ABZ": ("Aberdeen", 57.2019, -2.1978),
    "MAN": ("Manchester", 53.3537, -2.2750),
    "STN": ("Stansted", 51.8850, 0.2350),
    "EMA": ("East Midlands", 52.8311, -1.3281),
    "BRS": ("Bristol", 51.3827, -2.7191),
    "LPL": ("Liverpool", 53.3336, -2.8497),
    "SNN": ("Shannon", 52.7020, -8.9248),
}


def load(name, default):
    path = DATA / name
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError):
        return default


def distance_nm(lat1, lon1, lat2, lon2):
    radius = 3440.065
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * radius * math.asin(min(1, math.sqrt(a)))


def board_rows():
    board = load("airport-status.json", {}).get("flights", [])
    seen = {}
    for row in board:
        key = (row.get("airport"), row.get("flight_id"), row.get("scheduled_local"))
        seen[key] = row
    return list(seen.values())


def main():
    board = board_rows()
    eta = load("flight-eta-list.json", {})
    live = load("flights-uk.json", {})
    aircraft = eta.get("aircraft", [])
    contacts = live.get("aircraft", [])

    board_stats = defaultdict(Counter)
    board_airlines = defaultdict(Counter)
    delayed = defaultdict(list)
    for row in board:
        code = row.get("airport")
        if not code:
            continue
        status = row.get("status_class") or "unknown"
        board_stats[code][status] += 1
        board_stats[code]["total"] += 1
        airline = row.get("airline") or "Unknown"
        board_airlines[code][airline] += 1
        if status == "delayed":
            delayed[code].append({
                "flight_id": row.get("flight_id"),
                "airline": airline,
                "destination": row.get("destination"),
                "scheduled_local": row.get("scheduled_local"),
                "delay_minutes": row.get("delay_minutes"),
                "status": row.get("status"),
            })

    by_airline = Counter()
    by_airline_in = Counter()
    by_airline_out = Counter()
    by_origin = Counter()
    by_destination = Counter()
    airport_in = defaultdict(list)
    airport_out = defaultdict(list)
    route_suspect = 0
    no_route = 0

    for item in aircraft:
        origin = item.get("origin") or {}
        destination = item.get("destination") or {}
        origin_code = (origin.get("iata") or "").upper()
        dest_code = (destination.get("iata") or "").upper()
        airline = item.get("airline") or "Unknown"
        by_airline[airline] += 1
        if origin_code:
            by_origin[origin_code] += 1
        if dest_code:
            by_destination[dest_code] += 1
        if item.get("route_suspect"):
            route_suspect += 1
        if not origin_code and not dest_code:
            no_route += 1
        if dest_code in AIRPORTS:
            by_airline_in[airline] += 1
            airport_in[dest_code].append({
                "callsign": item.get("callsign"),
                "registration": item.get("registration"),
                "airline": airline,
                "origin": origin_code,
                "origin_name": origin.get("city") or origin.get("name"),
                "eta_utc": item.get("eta_utc"),
                "minutes_remaining": item.get("minutes_remaining"),
                "alt_ft": item.get("alt_ft"),
                "route_suspect": bool(item.get("route_suspect")),
            })
        if origin_code in AIRPORTS:
            by_airline_out[airline] += 1
            airport_out[origin_code].append({
                "callsign": item.get("callsign"),
                "registration": item.get("registration"),
                "airline": airline,
                "destination": dest_code,
                "destination_name": destination.get("city") or destination.get("name"),
                "eta_utc": item.get("eta_utc"),
                "minutes_remaining": item.get("minutes_remaining"),
                "alt_ft": item.get("alt_ft"),
                "route_suspect": bool(item.get("route_suspect")),
            })

    ground = defaultdict(list)
    for contact in contacts:
        if contact.get("alt_ft") != "ground":
            continue
        lat, lon = contact.get("lat"), contact.get("lon")
        if not isinstance(lat, (int, float)) or not isinstance(lon, (int, float)):
            continue
        for code, (name, alat, alon) in AIRPORTS.items():
            if distance_nm(lat, lon, alat, alon) <= 10:
                ground[code].append({
                    "callsign": contact.get("callsign"),
                    "registration": contact.get("registration"),
                    "type": contact.get("type"),
                })

    airports = {}
    for code, (name, _lat, _lon) in AIRPORTS.items():
        stats = board_stats[code]
        inbound = sorted(airport_in.get(code, []), key=lambda x: x.get("minutes_remaining") if x.get("minutes_remaining") is not None else 9999)
        outbound = sorted(airport_out.get(code, []), key=lambda x: x.get("minutes_remaining") if x.get("minutes_remaining") is not None else 9999)
        airports[code] = {
            "code": code,
            "name": name,
            "board": {
                "total": stats["total"],
                "delayed": stats["delayed"],
                "cancelled": stats["cancelled"],
                "on_time": stats["on_time"],
                "boarding": stats["boarding"],
                "departed": stats["departed"],
                "unknown": stats["unknown"] + stats["gate_closed"],
            },
            "sky": {
                "inbound": len(inbound),
                "outbound": len(outbound),
                "domestic": sum(1 for x in inbound if x.get("origin") == code),
            },
            "ground": len(ground.get(code, [])),
            "airlines": [{"name": k, "count": v} for k, v in board_airlines[code].most_common(5)],
            "next_inbound": inbound[:5],
            "next_outbound": outbound[:5],
            "delayed_flights": sorted(delayed.get(code, []), key=lambda x: -(x.get("delay_minutes") or 0))[:5],
            "ground_aircraft": ground.get(code, [])[:8],
        }

    payload = {
        "generated_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "note": "Official airport boards grouped with visible ADS-B traffic. Ground counts are aircraft within 10 nautical miles of the airport and transmitting on the ground. Sky groups use the callsign route lookup; route mismatch is shown.",
        "counts": {
            "airports": len(AIRPORTS),
            "board_departures": len(board),
            "board_delayed": sum(1 for r in board if r.get("status_class") == "delayed"),
            "board_cancelled": sum(1 for r in board if r.get("status_class") == "cancelled"),
            "airborne": len(aircraft),
            "airborne_routed": sum(1 for x in aircraft if x.get("origin") or x.get("destination")),
            "route_suspect": route_suspect,
            "route_unknown": no_route,
            "ground": sum(len(v) for v in ground.values()),
        },
        "airports": airports,
        "sky_groups": {
            "by_airline": [
                {"name": k, "count": v, "inbound": by_airline_in[k], "outbound": by_airline_out[k]}
                for k, v in by_airline.most_common(25)
            ],
            "by_origin": [{"code": k, "count": v} for k, v in by_origin.most_common(25)],
            "by_destination": [{"code": k, "count": v} for k, v in by_destination.most_common(25)],
        },
    }
    OUT.write_text(json.dumps(payload, indent=2, sort_keys=True) + "\n")
    print(f"wrote {OUT.relative_to(ROOT)}: {len(board)} board rows, {len(aircraft)} airborne, {payload['counts']['ground']} on ground")


if __name__ == "__main__":
    main()
