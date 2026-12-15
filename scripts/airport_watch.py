#!/usr/bin/env python3
"""Read official airport departure pages and record status changes.

Adapters cover Heathrow, Gatwick, Luton, Dublin, Southampton, Aberdeen,
Manchester, Stansted, East Midlands, Bristol, Liverpool, Shannon, Exeter,
Norwich, Bournemouth, Belfast International, Belfast City, Cork, Edinburgh,
Glasgow Prestwick and Inverness. Every run
stores the current board and appends only status changes to a history file, so
announcement times can be measured later.
"""
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo
import gzip
import json
import re
import urllib.request

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "airport-status.json"
SUMMARY = ROOT / "data" / "airport-status-summary.json"
STATE = ROOT / "data" / "airport-status-state.json"
HISTORY = ROOT / "data" / "airport-status-history.jsonl"
LONDON = ZoneInfo("Europe/London")
DUBLIN = ZoneInfo("Europe/Dublin")
AIRLINE_ICAO = {
    "AA": "AAL", "AC": "ACA", "AF": "AFR", "AI": "AIC", "AS": "ASA", "AY": "FIN",
    "BA": "BAW", "BY": "TOM", "DL": "DAL", "EI": "EIN", "FR": "RYR", "IB": "IBE",
    "KL": "KLM", "LH": "DLH", "LO": "LOT", "LS": "EXS", "MH": "MAS", "PC": "PGT",
    "QR": "QTR", "RK": "RYR", "SK": "SAS", "SQ": "SIA", "SV": "SVA", "TK": "THY", "U2": "EZY",
    "UA": "UAL", "VS": "VIR", "W6": "WZZ", "W9": "WZZ",
}
NOTE = (
    "Official airport departure boards, read from public airport endpoints. "
    "Times are local airport time unless marked UTC. This is a snapshot, not a guarantee."
)
HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36",
    "Accept": "text/html,application/json;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-GB,en;q=0.9",
}


def now_utc():
    return datetime.now(timezone.utc)


def iso(value):
    return value.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def fetch_text(url):
    headers = dict(HEADERS)
    if "heathrow" in url:
        headers["Origin"] = "https://www.heathrow.com"
        headers["Referer"] = "https://www.heathrow.com/departures"
        headers["Accept"] = "application/json"
    request = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(request, timeout=35) as response:
        body = response.read()
        if response.headers.get("Content-Encoding") == "gzip":
            body = gzip.decompress(body)
        return body.decode("utf-8", "replace")


def post_json(url, payload):
    request = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={**HEADERS, "Content-Type": "application/json", "Accept": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=35) as response:
        return json.load(response)


def parse_clock(value):
    if not value:
        return None
    try:
        return datetime.strptime(value.strip(), "%H:%M")
    except (TypeError, ValueError):
        return None


def parse_local(value):
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(value)
    except ValueError:
        return None
    return parsed.replace(tzinfo=LONDON) if parsed.tzinfo is None else parsed


def minutes_late(scheduled, actual):
    a, b = parse_clock(scheduled), parse_clock(actual)
    if not a or not b:
        return None
    delta = (b - a).total_seconds() / 60
    if delta < -720:
        delta += 1440
    return int(round(delta))


def guess_callsign(flight_id):
    value = (flight_id or "").strip().upper()
    if not value:
        return None
    if value[:3].isalpha() and value[:3] not in AIRLINE_ICAO:
        return value
    return AIRLINE_ICAO.get(value[:2], "") + value[2:] or None


def classify(status):
    text = (status or "").lower()
    if "cancel" in text:
        return "cancelled"
    if "delay" in text:
        return "delayed"
    if "departed" in text or "airborne" in text or "taxied" in text:
        return "departed"
    if "gate closed" in text:
        return "gate_closed"
    if "boarding" in text or "final call" in text or "go to gate" in text or "gate open" in text or "gate closes" in text or "gate info" in text or "flight closing" in text or "due to depart" in text or "departing at" in text:
        return "boarding"
    if "on time" in text or "on schedule" in text or "expected" in text or "estimated" in text or "scheduled" in text or "check in" in text or "check-in" in text or "bag drop" in text or "security" in text or "wait in lounge" in text:
        return "on_time"
    return "unknown"


def parse_heathrow():
    date = datetime.now(LONDON).date().isoformat()
    url = f"https://api-dp-prod.dp.heathrow.com/pihub/flights/departures?date={date}"
    records = []
    for item in json.loads(fetch_text(url)):
        service = item.get("flightService") or {}
        if service.get("arrivalOrDeparture") != "D":
            continue
        if service.get("codeShareStatus") == "CODESHARE_MARKETING_FLIGHT":
            continue
        movement = service.get("aircraftMovement") or {}
        statuses = movement.get("aircraftMovementStatus") or []
        status = statuses[0] if statuses else {}
        status_data = {row.get("localisationKey"): row.get("data") for row in status.get("statusData") or []}
        route = movement.get("route") or {}
        ports = route.get("portsOfCall") or []
        origin = next((p for p in ports if p.get("portOfCallType") == "ORIGIN"), {})
        destination = next((p for p in ports if p.get("portOfCallType") == "DESTINATION"), {})
        origin_times = (origin.get("operatingTimes") or {}).get("scheduled") or {}
        destination_times = (destination.get("operatingTimes") or {}).get("scheduled") or {}
        terminal = (((origin.get("airportFacility") or {}).get("terminalFacility") or {}).get("code"))
        gate = (((origin.get("airportFacility") or {}).get("terminalFacility") or {}).get("gateFacility") or {}).get("gateNumber")
        status_text = status.get("message") or status.get("name") or ""
        status_class = classify(status_text)
        status_time = status_data.get("Delayed") or status_data.get("Departed") or status_data.get("OnTime")
        scheduled_local = origin_times.get("local")
        records.append({
            "airport": "LHR",
            "airport_name": "Heathrow",
            "direction": "D",
            "flight_id": service.get("iataFlightIdentifier"),
            "icao": service.get("icaoFlightIdentifier"),
            "airline": ((service.get("airlineParty") or {}).get("name")),
            "destination": ((destination.get("airportFacility") or {}).get("iataIdentifier")),
            "destination_name": ((destination.get("airportFacility") or {}).get("name")),
            "scheduled_local": scheduled_local,
            "scheduled_utc": origin_times.get("utc"),
            "destination_scheduled_local": destination_times.get("local"),
            "status": status_text,
            "status_class": status_class,
            "status_code": status.get("statusCode"),
            "status_time_local": status_time,
            "delay_minutes": minutes_late((scheduled_local or "").split("T")[-1][:5], status_time) if status_class == "delayed" else None,
            "terminal": terminal,
            "gate": gate,
            "source_url": url,
        })
    return records


def strip_tags(value):
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", value or "")).strip()


def parse_gatwick():
    url = ("https://www.gatwickairport.com/on/demandware.store/Sites-Gatwick-Site/"
           "en_GB/LiveFlights-FetchFlights?page=0&terminal=all&destination=D&search=")
    page = fetch_text(url)
    records = []
    for match in re.finditer(r'<tr class="flight-line[^"]*" id="([^"]+)">(.*?)</tr>', page, re.S):
        flight_key, block = match.group(1), match.group(2)
        parts = flight_key.split("_")
        if len(parts) < 3:
            continue
        flight_id, date, direction = parts[0], parts[1], parts[2]
        time_match = re.search(r'<td class="time">\s*(.*?)\s*</td>', block, re.S)
        destination_match = re.search(r'<td class="destination">\s*(.*?)\s*</td>', block, re.S)
        cells = [strip_tags(v) for v in re.findall(r'<td class="d-none d-md-table-cell">(.*?)</td>', block, re.S)]
        status = cells[1] if len(cells) > 1 else ""
        scheduled = strip_tags(time_match.group(1)) if time_match else ""
        status_class = classify(status)
        status_time_match = re.search(r'(\d{2}:\d{2})', status)
        status_time = status_time_match.group(1) if status_time_match else None
        records.append({
            "airport": "LGW",
            "airport_name": "Gatwick",
            "direction": direction,
            "flight_id": flight_id,
            "icao": None,
            "airline": None,
            "destination": strip_tags(destination_match.group(1)) if destination_match else None,
            "destination_name": strip_tags(destination_match.group(1)) if destination_match else None,
            "scheduled_local": f"{date}T{scheduled}:00" if scheduled else None,
            "scheduled_utc": None,
            "destination_scheduled_local": None,
            "status": status,
            "status_class": status_class,
            "status_code": None,
            "status_time_local": status_time,
            "delay_minutes": minutes_late(scheduled, status_time) if status_class == "delayed" else None,
            "terminal": cells[3] if len(cells) > 3 else None,
            "gate": cells[2] if len(cells) > 2 else None,
            "source_url": url,
        })
    return records


def parse_dublin():
    date = datetime.now(DUBLIN).date().isoformat()
    url = f"https://www.dublinairport.com/api/flight-listing/departures?date={date}&limit=100"
    payload = json.loads(fetch_text(url))
    records = []
    for item in payload.get("content", []):
        scheduled = item.get("scheduledDateTime")
        estimated = item.get("estimatedDateTime")
        scheduled_dt = parse_local(scheduled)
        if scheduled_dt:
            scheduled_dt = scheduled_dt.astimezone(DUBLIN) if scheduled_dt.tzinfo else scheduled_dt.replace(tzinfo=DUBLIN)
        estimated_dt = parse_local(estimated)
        if estimated_dt:
            estimated_dt = estimated_dt.astimezone(DUBLIN) if estimated_dt.tzinfo else estimated_dt.replace(tzinfo=DUBLIN)
        status_message = (item.get("statusMessage") or "").strip()
        status_class = classify(status_message)
        if item.get("status") == 3 or item.get("isDelayed"):
            if status_class not in ("departed", "cancelled"):
                status_class = "delayed"
        status_time = estimated_dt.strftime("%H:%M") if estimated_dt else None
        status = status_message
        if status_class == "delayed" and status_time:
            if status_message.upper() == "DELAYED":
                status = f"DELAYED to {status_time}"
            elif "delayed" not in status_message.lower():
                status = f"{status_message} · delayed to {status_time}".strip(" ·")
        records.append({
            "airport": "DUB",
            "airport_name": "Dublin",
            "direction": "D",
            "flight_id": item.get("flightIdentity"),
            "icao": guess_callsign(item.get("flightIdentity")),
            "airline": item.get("carrierName"),
            "destination": item.get("airportCode"),
            "destination_name": item.get("destinationAirportName"),
            "scheduled_local": scheduled_dt.strftime("%Y-%m-%dT%H:%M:%S") if scheduled_dt else None,
            "scheduled_utc": scheduled,
            "destination_scheduled_local": None,
            "status": status,
            "status_class": status_class,
            "status_code": item.get("status"),
            "status_time_local": status_time,
            "delay_minutes": minutes_late(scheduled_dt.strftime("%H:%M") if scheduled_dt else None, status_time) if status_class == "delayed" else None,
            "terminal": item.get("terminalName"),
            "gate": item.get("gate"),
            "source_url": url,
        })
    return records


MAG_QUERY = """
query($airportCode: String!, $startDate: AWSDateTime, $endDate: AWSDateTime, $size: Int, $from: Int) {
  allDeparturesWithinMonth(tenant: $airportCode, startDate: $startDate, endDate: $endDate, size: $size, from: $from) {
    scheduledDepartureDateTime
    estimatedDepartureDateTime
    actualDepartureDateTime
    arrivalAirport { name cityName countryName code }
    departureAirport { name cityName countryName code }
    flightNumber
    airline { name code }
    departureGate { name number action }
    departureTerminal
    status
  }
}
"""


def parse_mag(code, name):
    url = "https://d3ebfrkw2baepa.cloudfront.net"
    date = datetime.now(LONDON).date()
    payload = {
        "query": MAG_QUERY,
        "variables": {
            "airportCode": code,
            "startDate": f"{date.isoformat()}T00:00:00Z",
            "endDate": f"{(date + timedelta(days=1)).isoformat()}T00:00:00Z",
            "size": 1000,
            "from": 0,
        },
    }
    rows = (post_json(url, payload).get("data") or {}).get("allDeparturesWithinMonth") or []
    records = []
    for item in rows:
        scheduled = parse_local(item.get("scheduledDepartureDateTime"))
        estimated = parse_local(item.get("estimatedDepartureDateTime"))
        actual = parse_local(item.get("actualDepartureDateTime"))
        if scheduled:
            scheduled = scheduled.astimezone(LONDON)
        if estimated:
            estimated = estimated.astimezone(LONDON)
        if actual:
            actual = actual.astimezone(LONDON)
        status = (item.get("status") or "").strip()
        status_class = classify(status)
        if actual:
            status_class = "departed"
        elif status_class not in ("cancelled", "delayed") and estimated and scheduled and (estimated - scheduled).total_seconds() >= 600:
            status_class = "delayed"
        shown = actual or estimated
        delay = int(round((shown - scheduled).total_seconds() / 60)) if status_class == "delayed" and shown and scheduled else None
        destination = item.get("arrivalAirport") or {}
        records.append({
            "airport": code,
            "airport_name": name,
            "direction": "D",
            "flight_id": item.get("flightNumber"),
            "icao": guess_callsign(item.get("flightNumber")),
            "airline": (item.get("airline") or {}).get("name"),
            "destination": destination.get("code") or destination.get("cityName"),
            "destination_name": destination.get("name") or destination.get("cityName"),
            "scheduled_local": scheduled.strftime("%Y-%m-%dT%H:%M:%S") if scheduled else None,
            "scheduled_utc": scheduled.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ") if scheduled else None,
            "destination_scheduled_local": None,
            "status": status,
            "status_class": status_class,
            "status_code": status,
            "status_time_local": shown.strftime("%H:%M") if shown and status_class in ("delayed", "departed") else None,
            "delay_minutes": delay,
            "terminal": item.get("departureTerminal"),
            "gate": (item.get("departureGate") or {}).get("number"),
            "source_url": url,
        })
    return records


def parse_bristol():
    url = "https://www.bristolairport.co.uk/arrivals-and-departures/departures/?view=next24hours"
    page = fetch_text(url)
    date = datetime.now(LONDON).date().isoformat()
    records = []
    for row in re.findall(r"<tr[^>]*>(.*?)</tr>", page, re.S):
        if "flights__mobile-row-only" in row:
            continue
        cells = [strip_tags(c) for c in re.findall(r"<td[^>]*>(.*?)</td>", row, re.S)]
        if len(cells) < 5:
            continue
        destination, airline, flight, scheduled, status = cells[:5]
        status = status.strip() or "Scheduled"
        flight = re.sub(r"\s+", "", flight)
        if not re.match(r"^[A-Z0-9]{2,3}\d+$", flight) or not re.match(r"^\d{2}:\d{2}$", scheduled):
            continue
        status_class = classify(status)
        status_time_match = re.search(r"(\d{2}:\d{2})", status)
        status_time = status_time_match.group(1) if status_time_match else None
        records.append({
            "airport": "BRS",
            "airport_name": "Bristol",
            "direction": "D",
            "flight_id": flight,
            "icao": guess_callsign(flight),
            "airline": airline,
            "destination": destination,
            "destination_name": destination,
            "scheduled_local": f"{date}T{scheduled}:00",
            "scheduled_utc": None,
            "destination_scheduled_local": None,
            "status": status,
            "status_class": status_class,
            "status_code": status,
            "status_time_local": status_time if status_class in ("delayed", "departed") else None,
            "delay_minutes": minutes_late(scheduled, status_time) if status_class == "delayed" else None,
            "terminal": None,
            "gate": None,
            "source_url": url,
        })
    return records


def parse_kmp(base, code, name, tz):
    url = base.rstrip("/") + f"/api/liveflightsapi/retrieveliveflights?iataCode={code.lower()}"
    payload = json.loads(fetch_text(url))
    records = []
    for item in payload.get("departures", []):
        scheduled = parse_local(item.get("scheduledDateTime"))
        estimated = parse_local(item.get("estimatedDateTime"))
        if scheduled:
            scheduled = scheduled.replace(tzinfo=tz) if scheduled.tzinfo is None else scheduled.astimezone(tz)
        if estimated:
            estimated = estimated.replace(tzinfo=tz) if estimated.tzinfo is None else estimated.astimezone(tz)
        status = ((item.get("statusMessage") or {}).get("mainMessage") or "").strip()
        if not status:
            status = "On time" if item.get("flightStatus") == "S" else (item.get("flightStatusDesc") or "")
        status_class = classify(status)
        if item.get("flightIsCancelled"):
            status_class = "cancelled"
        elif status_class not in ("departed", "cancelled") and estimated and scheduled and (estimated - scheduled).total_seconds() >= 600:
            status_class = "delayed"
        shown = estimated or scheduled
        flight = re.sub(r"\s+", "", item.get("flightNumber") or "")
        records.append({
            "airport": code,
            "airport_name": name,
            "direction": "D",
            "flight_id": flight,
            "icao": (item.get("callSign") or guess_callsign(flight)),
            "airline": item.get("airlineName"),
            "destination": item.get("locationCode") or item.get("location"),
            "destination_name": item.get("location"),
            "scheduled_local": scheduled.strftime("%Y-%m-%dT%H:%M:%S") if scheduled else None,
            "scheduled_utc": scheduled.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ") if scheduled else None,
            "destination_scheduled_local": None,
            "status": status,
            "status_class": status_class,
            "status_code": item.get("flightStatus"),
            "status_time_local": shown.strftime("%H:%M") if shown and status_class in ("delayed", "departed") else None,
            "delay_minutes": int(round((estimated - scheduled).total_seconds() / 60)) if status_class == "delayed" and estimated and scheduled else None,
            "terminal": item.get("terminalCode"),
            "gate": item.get("gateCode"),
            "source_url": url,
        })
    return records


def parse_umbraco(base, code, name):
    url = base.rstrip("/") + "/Umbraco/api/FlightsApi/RetrieveFlights"
    payload = json.loads(fetch_text(url))
    records = []
    for item in payload.get("departures", []):
        scheduled_dt = parse_local(item.get("scheduledDateTime"))
        if scheduled_dt:
            scheduled_dt = scheduled_dt.replace(tzinfo=LONDON) if scheduled_dt.tzinfo is None else scheduled_dt.astimezone(LONDON)
        estimated_dt = parse_local(item.get("estimatedDateTime"))
        if estimated_dt:
            estimated_dt = estimated_dt.replace(tzinfo=LONDON) if estimated_dt.tzinfo is None else estimated_dt.astimezone(LONDON)
        status = ((item.get("statusMessage") or {}).get("mainMessage") or "").strip()
        status_class = classify(status)
        if estimated_dt and scheduled_dt and status_class not in ("departed", "cancelled"):
            if (estimated_dt - scheduled_dt).total_seconds() >= 600:
                status_class = "delayed"
        status_time = estimated_dt.strftime("%H:%M") if estimated_dt else None
        delay = None
        if status_class == "delayed" and scheduled_dt and estimated_dt:
            delay = int(round((estimated_dt - scheduled_dt).total_seconds() / 60))
        records.append({
            "airport": code,
            "airport_name": name,
            "direction": "D",
            "flight_id": item.get("flightNumber"),
            "icao": guess_callsign(item.get("flightNumber")),
            "airline": item.get("airlineName"),
            "destination": item.get("locationCode") or item.get("location"),
            "destination_name": item.get("location"),
            "scheduled_local": scheduled_dt.strftime("%Y-%m-%dT%H:%M:%S") if scheduled_dt else None,
            "scheduled_utc": scheduled_dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ") if scheduled_dt else None,
            "destination_scheduled_local": None,
            "status": status,
            "status_class": status_class,
            "status_code": (item.get("statusMessage") or {}).get("colourClass"),
            "status_time_local": status_time if status_class in ("delayed", "departed") else None,
            "delay_minutes": delay,
            "terminal": None,
            "gate": None,
            "source_url": url,
        })
    return records


def parse_luton():
    url = "https://www.london-luton.co.uk/flights/departures"
    page = fetch_text(url)
    date = datetime.now(LONDON).date().isoformat()
    records = []
    pattern = re.compile(
        r'data-flightstatus="([^"]*)"[^>]*data-flightorgdest="([^"]*)"[^>]*'
        r"data-flighttime='([^']*)'[^>]*data-detailsurl='([^']*)'",
        re.S,
    )
    for status, destination, scheduled, details in pattern.findall(page):
        flight_match = re.search(r"fltnmbr=([A-Z0-9]+)", details)
        if not flight_match:
            continue
        flight_id = flight_match.group(1)
        status_class = classify(status)
        status_time_match = re.search(r"(\d{2}:\d{2})", status)
        status_time = status_time_match.group(1) if status_time_match else None
        records.append({
            "airport": "LTN",
            "airport_name": "Luton",
            "direction": "D",
            "flight_id": flight_id,
            "icao": guess_callsign(flight_id),
            "airline": None,
            "destination": strip_tags(destination),
            "destination_name": strip_tags(destination),
            "scheduled_local": f"{date}T{scheduled}:00" if scheduled else None,
            "scheduled_utc": None,
            "destination_scheduled_local": None,
            "status": strip_tags(status),
            "status_class": status_class,
            "status_code": None,
            "status_time_local": status_time,
            "delay_minutes": minutes_late(scheduled, status_time) if status_class == "delayed" else None,
            "terminal": None,
            "gate": None,
            "source_url": url,
        })
    return records


def enrich_live(records):
    live = {}
    snapshot = ROOT / "data" / "flights-uk.json"
    if snapshot.exists():
        try:
            for contact in json.loads(snapshot.read_text()).get("aircraft", []):
                callsign = (contact.get("callsign") or "").strip().upper()
                if callsign:
                    live[callsign] = contact
        except (OSError, ValueError):
            live = {}
    for record in records:
        if not (record.get("status") or "").strip():
            record["status"] = "Scheduled"
            if record.get("status_class") == "unknown":
                record["status_class"] = "on_time"
        callsign = (record.get("icao") or guess_callsign(record.get("flight_id")) or "").strip().upper()
        contact = live.get(callsign)
        record["registration"] = contact.get("registration") if contact else None
        record["aircraft_type"] = (contact.get("type") or contact.get("description")) if contact else None


def parse_html_departures(url, code, name, header="To", tz=LONDON):
    page = fetch_text(url)
    records = []
    for table in re.findall(r"<table[^>]*>.*?</table>", page, re.S | re.I):
        if header.lower() not in strip_tags(table.split("</tr>", 1)[0]).lower():
            continue
        for row in re.findall(r"<tr[^>]*>(.*?)</tr>", table, re.S | re.I):
            cells = [strip_tags(re.sub(r'<span class="details-for-small">.*?</span>', '', c, flags=re.S | re.I))
                     for c in re.findall(r"<td[^>]*>(.*?)</td>", row, re.S | re.I)]
            if len(cells) < 6:
                continue
            destination, airline, flight, date_text, scheduled_text, status = cells[:6]
            flight = re.sub(r"\s+", "", flight)
            if not re.match(r"^[A-Z0-9]{2,4}\d+[A-Z]?$", flight) or not re.match(r"^\d{2}:\d{2}$", scheduled_text):
                continue
            date_match = re.match(r"^(\d{2})/(\d{2})$", date_text)
            if not date_match:
                continue
            day, month = (int(x) for x in date_match.groups())
            try:
                scheduled = datetime(now_utc().year, month, day, int(scheduled_text[:2]), int(scheduled_text[3:]), tzinfo=tz)
            except ValueError:
                continue
            status = status.strip() or "Scheduled"
            status_class = classify(status)
            status_time = re.search(r"(\d{2}:\d{2})", status)
            records.append({
                "airport": code,
                "airport_name": name,
                "direction": "D",
                "flight_id": flight,
                "icao": guess_callsign(flight),
                "airline": airline,
                "destination": destination,
                "destination_name": destination,
                "scheduled_local": scheduled.strftime("%Y-%m-%dT%H:%M:%S"),
                "scheduled_utc": scheduled.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                "destination_scheduled_local": None,
                "status": status,
                "status_class": status_class,
                "status_code": status,
                "status_time_local": status_time.group(1) if status_time and status_class in ("delayed", "departed") else None,
                "delay_minutes": minutes_late(scheduled_text, status_time.group(1)) if status_class == "delayed" and status_time else None,
                "terminal": None,
                "gate": None,
                "source_url": url,
            })
    return records


def parse_belfast_international():
    url = "https://www.belfastairport.com/act/flight-tracker/flights/departures?hours=12&limit=200"
    request = urllib.request.Request(url, headers={
        **HEADERS,
        "Accept": "application/json, text/plain, */*",
        "Referer": "https://www.belfastairport.com/flights/departures",
        "X-Requested-With": "XMLHttpRequest",
    })
    with urllib.request.urlopen(request, timeout=35) as response:
        payload = json.load(response)
    records = []
    for item in (payload.get("data") or {}).get("flights", []):
        scheduled = parse_local((item.get("scheduledTime") or "").replace("Z", "+00:00"))
        estimated = parse_local((item.get("estimatedTime") or "").replace("Z", "+00:00"))
        actual = parse_local((item.get("actualTime") or "").replace("Z", "+00:00"))
        if not scheduled:
            continue
        scheduled, estimated, actual = (d.astimezone(LONDON) if d else None for d in (scheduled, estimated, actual))
        status = ((item.get("status") or {}).get("text") or "").strip() or "Scheduled"
        status_class = classify(status)
        if actual:
            status_class = "departed"
        elif status_class not in ("cancelled", "delayed") and estimated and (estimated - scheduled).total_seconds() >= 600:
            status_class = "delayed"
        flight = re.sub(r"\s+", "", item.get("flightNumber") or "")
        records.append({
            "airport": "BFS",
            "airport_name": "Belfast International",
            "direction": "D",
            "flight_id": flight,
            "icao": guess_callsign(flight),
            "airline": (item.get("airline") or {}).get("name"),
            "destination": item.get("destination"),
            "destination_name": item.get("destinationName") or item.get("destinationDisplayName"),
            "scheduled_local": scheduled.strftime("%Y-%m-%dT%H:%M:%S"),
            "scheduled_utc": scheduled.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "destination_scheduled_local": None,
            "status": status,
            "status_class": status_class,
            "status_code": (item.get("status") or {}).get("code"),
            "status_time_local": (actual or estimated).strftime("%H:%M") if (actual or estimated) and status_class in ("delayed", "departed") else None,
            "delay_minutes": int(round((estimated - scheduled).total_seconds() / 60)) if status_class == "delayed" and estimated else None,
            "terminal": item.get("terminal"),
            "gate": item.get("gate"),
            "source_url": url,
        })
    return records


def parse_belfast_city():
    url = "https://www.belfastcityairport.com/flight-info/departures"
    page = fetch_text(url)
    records = []
    for table in re.findall(r"<table[^>]*>.*?</table>", page, re.S | re.I):
        if "departing to" not in strip_tags(table.split("</tr>", 1)[0]).lower():
            continue
        for row in re.findall(r"<tr[^>]*>(.*?)</tr>", table, re.S | re.I):
            cells = [strip_tags(re.sub(r'<span class="mobile-th">.*?</span>', '', c, flags=re.S | re.I))
                     for c in re.findall(r"<td[^>]*>(.*?)</td>", row, re.S | re.I)]
            if len(cells) < 4:
                continue
            scheduled_text, flight, destination, airline, status = (cells + [""] * 5)[:5]
            airline = re.sub(r"\s*logo\s*$", "", airline).strip()
            flight = re.sub(r"\s+", "", flight)
            if not re.match(r"^[A-Z0-9]{2,4}\d+[A-Z]?$", flight) or not re.match(r"^\d{2}:\d{2}$", scheduled_text):
                continue
            now_local = datetime.now(LONDON)
            scheduled = now_local.replace(hour=int(scheduled_text[:2]), minute=int(scheduled_text[3:]), second=0, microsecond=0)
            status = status.strip() or "Scheduled"
            status_class = classify(status)
            status_time = re.search(r"(\d{2}:\d{2})", status)
            records.append({
                "airport": "BHD",
                "airport_name": "Belfast City",
                "direction": "D",
                "flight_id": flight,
                "icao": guess_callsign(flight),
                "airline": airline,
                "destination": destination,
                "destination_name": destination,
                "scheduled_local": scheduled.strftime("%Y-%m-%dT%H:%M:%S"),
                "scheduled_utc": scheduled.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                "destination_scheduled_local": None,
                "status": status,
                "status_class": status_class,
                "status_code": status,
                "status_time_local": status_time.group(1) if status_time and status_class in ("delayed", "departed") else None,
                "delay_minutes": minutes_late(scheduled_text, status_time.group(1)) if status_class == "delayed" and status_time else None,
                "terminal": None,
                "gate": None,
                "source_url": url,
            })
    return records


def parse_cork():
    date = datetime.now(DUBLIN).date().isoformat()
    url = f"https://www.corkairport.com/api/flight-listing/departures?date={date}&limit=200"
    request = urllib.request.Request(url, headers={**HEADERS, "Accept": "application/json"})
    with urllib.request.urlopen(request, timeout=35) as response:
        payload = json.load(response)
    records = []
    for item in payload.get("content", []):
        scheduled = parse_local((item.get("scheduledDateTime") or "").replace("Z", "+00:00"))
        estimated = parse_local((item.get("estimatedDateTime") or "").replace("Z", "+00:00"))
        if not scheduled:
            continue
        scheduled = scheduled.astimezone(DUBLIN)
        estimated = estimated.astimezone(DUBLIN) if estimated else None
        status = (item.get("statusMessage") or "").strip() or "On schedule"
        status_class = classify(status)
        if item.get("isDelayed"):
            status_class = "delayed"
        if status_class not in ("delayed", "cancelled") and estimated and (estimated - scheduled).total_seconds() >= 600:
            status_class = "delayed"
        flight = re.sub(r"\s+", "", item.get("flightIdentity") or "")
        records.append({
            "airport": "ORK",
            "airport_name": "Cork",
            "direction": "D",
            "flight_id": flight,
            "icao": guess_callsign(flight),
            "airline": item.get("carrierName"),
            "destination": item.get("airportCode"),
            "destination_name": item.get("destinationAirportName"),
            "scheduled_local": scheduled.strftime("%Y-%m-%dT%H:%M:%S"),
            "scheduled_utc": scheduled.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "destination_scheduled_local": None,
            "status": status,
            "status_class": status_class,
            "status_code": item.get("status"),
            "status_time_local": estimated.strftime("%H:%M") if estimated and status_class == "delayed" else None,
            "delay_minutes": int(round((estimated - scheduled).total_seconds() / 60)) if status_class == "delayed" and estimated else None,
            "terminal": item.get("terminalName"),
            "gate": item.get("gate"),
            "source_url": url,
        })
    return records


def parse_edinburgh():
    url = "https://kabrudlev2.edinburghairport.com/api/flights/departures"
    request = urllib.request.Request(url, headers={**HEADERS, "Accept": "application/json"})
    with urllib.request.urlopen(request, timeout=35) as response:
        payload = json.load(response)
    records = []
    for item in payload if isinstance(payload, list) else []:
        scheduled = parse_local((item.get("dateTime") or "").replace(" ", "T"))
        if not scheduled:
            continue
        status = (item.get("Status") or "").strip() or "On time"
        flight = re.sub(r"\s+", "", item.get("FlightNo") or "")
        status_time = re.search(r"\b(\d{3,4})\b\s*$", status)
        records.append({
            "airport": "EDI",
            "airport_name": "Edinburgh",
            "direction": "D",
            "flight_id": flight,
            "icao": guess_callsign(flight),
            "airline": item.get("Airline"),
            "destination": None,
            "destination_name": item.get("PortOfCallA"),
            "scheduled_local": scheduled.strftime("%Y-%m-%dT%H:%M:%S"),
            "scheduled_utc": scheduled.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "destination_scheduled_local": None,
            "status": status,
            "status_class": classify(status),
            "status_time_local": status_time.group(1).zfill(4)[:2] + ":" + status_time.group(1).zfill(4)[2:] if status_time else None,
            "delay_minutes": None,
            "terminal": None,
            "gate": item.get("Gate") or None,
            "source_url": url,
        })
    return records


def parse_prestwick():
    date = datetime.now(LONDON).date()
    url = "https://www.glasgowprestwick.com/wp-admin/admin-ajax.php?action=pa_fids_flights&type=departures"
    headers = {
        **HEADERS,
        "Accept": "application/json, text/javascript, */*; q=0.01",
        "X-Requested-With": "XMLHttpRequest",
        "Referer": "https://www.glasgowprestwick.com/arrivals-and-departures/",
        "Origin": "https://www.glasgowprestwick.com",
    }
    with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=35) as response:
        payload = json.load(response)
    records = []
    for item in (payload.get("data") or {}).get("flights", []):
        time_text = (item.get("departure_time") or "").strip()
        if not re.match(r"^\d{1,2}:\d{2}$", time_text):
            continue
        scheduled = parse_local(f"{date.isoformat()}T{time_text.zfill(5)}")
        if not scheduled:
            continue
        flight = re.sub(r"\s+", "", item.get("flight_number") or "")
        places = [str(item.get(f"destination_{i}") or "").strip() for i in range(1, 7)]
        destination = " / ".join(dict.fromkeys(p for p in places if p))
        status = " ".join(x for x in [item.get("remarks"), item.get("translation")] if x).strip() or "On time"
        records.append({
            "airport": "PIK",
            "airport_name": "Glasgow Prestwick",
            "direction": "D",
            "flight_id": flight,
            "icao": guess_callsign(flight),
            "airline": item.get("operator_name") or item.get("flight_prefix"),
            "destination": None,
            "destination_name": destination or None,
            "scheduled_local": scheduled.strftime("%Y-%m-%dT%H:%M:%S"),
            "scheduled_utc": scheduled.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "destination_scheduled_local": None,
            "status": status,
            "status_class": classify(status),
            "status_time_local": None,
            "delay_minutes": None,
            "terminal": None,
            "gate": None,
            "source_url": url,
        })
    return records


def parse_hial_departures(url, code, name):
    html = fetch_text(url)
    records = []
    for table in re.findall(r"<table[^>]*>.*?</table>", html, re.S | re.I):
        if not re.search(r"<th[^>]*>\s*To\s*</th>", table, re.I):
            continue
        for row in re.findall(r"<tr[^>]*>.*?</tr>", table, re.S | re.I):
            cells = [strip_tags(c) for c in re.findall(r"<td[^>]*>(.*?)</td>", row, re.S | re.I)]
            if len(cells) < 4:
                continue
            flight, scheduled_text, destination, status = cells[:4]
            match = re.match(r"(\d{1,2})(?:st|nd|rd|th)?\s+(\w+)\s+(\d{1,2}:\d{2})", scheduled_text)
            if not match:
                continue
            try:
                day, month_name, clock = match.groups()
                month = datetime.strptime(month_name[:3], "%b").month
                scheduled = datetime(datetime.now(LONDON).year, month, int(day),
                                     *map(int, clock.split(":")), tzinfo=LONDON)
            except ValueError:
                continue
            status = status.strip() or "On time"
            status_time = re.search(r"at\s+(\d{1,2}:\d{2})", status)
            records.append({
                "airport": code,
                "airport_name": name,
                "direction": "D",
                "flight_id": re.sub(r"\s+", "", flight),
                "icao": guess_callsign(flight),
                "airline": None,
                "destination": None,
                "destination_name": destination,
                "scheduled_local": scheduled.strftime("%Y-%m-%dT%H:%M:%S"),
                "scheduled_utc": scheduled.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                "destination_scheduled_local": None,
                "status": status,
                "status_class": classify(status),
                "status_time_local": status_time.group(1) if status_time else None,
                "delay_minutes": minutes_late(clock, status_time.group(1)) if classify(status) == "delayed" and status_time else None,
                "terminal": None,
                "gate": None,
                "source_url": url,
            })
    return records


def main():
    now = now_utc()
    records = []
    errors = []
    for name, reader in (
        ("LHR", parse_heathrow), ("LGW", parse_gatwick), ("LTN", parse_luton), ("DUB", parse_dublin),
        ("SOU", lambda: parse_umbraco("https://www.southamptonairport.com", "SOU", "Southampton")),
        ("ABZ", lambda: parse_umbraco("https://www.aberdeenairport.com", "ABZ", "Aberdeen")),
        ("MAN", lambda: parse_mag("MAN", "Manchester")),
        ("STN", lambda: parse_mag("STN", "Stansted")),
        ("EMA", lambda: parse_mag("EMA", "East Midlands")),
        ("BRS", parse_bristol),
        ("LPL", lambda: parse_kmp("https://lpl.content.kmp.co.uk", "LPL", "Liverpool", LONDON)),
        ("SNN", lambda: parse_kmp("https://snn.content.kmp.co.uk", "SNN", "Shannon", DUBLIN)),
        ("EXT", lambda: parse_html_departures("https://exeter-airport.co.uk/arrivals-departures/", "EXT", "Exeter")),
        ("NWI", lambda: parse_html_departures("https://www.norwichairport.co.uk/arrivals-departures/", "NWI", "Norwich")),
        ("BOH", lambda: parse_html_departures("https://www.bournemouthairport.com/arrivals-departures/", "BOH", "Bournemouth")),
        ("BFS", parse_belfast_international),
        ("BHD", parse_belfast_city),
        ("ORK", parse_cork),
        ("EDI", parse_edinburgh),
        ("PIK", parse_prestwick),
        ("INV", lambda: parse_hial_departures("https://www.hial.co.uk/inverness-airport/", "INV", "Inverness")),
    ):
        try:
            records.extend(reader())
        except Exception as exc:  # keep the other airport alive
            errors.append({"airport": name, "error": str(exc)})

    now_local = datetime.now(LONDON)
    def relevant(record):
        if record.get("status_class") in ("delayed", "cancelled"):
            return True
        scheduled = parse_local(record.get("scheduled_local"))
        if not scheduled:
            return True
        return now_local - timedelta(minutes=90) <= scheduled <= now_local + timedelta(hours=6)

    deduped = {}
    for record in records:
        key = (record.get("airport"), record.get("flight_id"), record.get("scheduled_local"), record.get("destination"))
        deduped.setdefault(key, record)
    records = [r for r in deduped.values() if relevant(r)]
    enrich_live(records)
    state = json.loads(STATE.read_text()) if STATE.exists() else {"flights": {}}
    previous = state.get("flights", {})
    current = {}
    changes = []
    for record in records:
        key = "|".join(str(record.get(k) or "") for k in ("airport", "flight_id", "scheduled_local", "direction"))
        old = previous.get(key)
        record["status_first_seen_utc"] = (
            old.get("status_first_seen_utc")
            if old and old.get("status") == record.get("status") and old.get("delay_minutes") == record.get("delay_minutes")
            else iso(now)
        )
        record["last_seen_utc"] = iso(now)
        current[key] = {field: record.get(field) for field in (
            "airport", "flight_id", "icao", "scheduled_local", "status",
            "status_class", "status_first_seen_utc", "last_seen_utc", "delay_minutes",
        )}
        if not old or old.get("status") != record.get("status") or old.get("delay_minutes") != record.get("delay_minutes"):
            changes.append({
                "observed_utc": iso(now),
                "airport": record.get("airport"),
                "flight_id": record.get("flight_id"),
                "icao": record.get("icao"),
                "scheduled_local": record.get("scheduled_local"),
                "status": record.get("status"),
                "status_class": record.get("status_class"),
                "status_time_local": record.get("status_time_local"),
                "delay_minutes": record.get("delay_minutes"),
                "previous_status": old.get("status") if old else None,
                "source_url": record.get("source_url"),
            })

    STATE.write_text(json.dumps({"generated_utc": iso(now), "flights": current}, indent=2) + "\n")
    counts = {
        "flights": len(records),
        "delayed": sum(1 for r in records if r.get("status_class") == "delayed"),
        "cancelled": sum(1 for r in records if r.get("status_class") == "cancelled"),
    }
    OUT.write_text(json.dumps({
        "generated_utc": iso(now),
        "source": "official airport departure boards",
        "note": NOTE,
        "errors": errors,
        "counts": counts,
        "flights": records,
    }, indent=2) + "\n")
    SUMMARY.write_text(json.dumps({
        "generated_utc": iso(now),
        "source": "official airport departure boards",
        "note": NOTE,
        "errors": errors,
        "counts": counts,
        "flights": [r for r in records if r.get("status_class") in ("delayed", "cancelled")],
    }, indent=2) + "\n")
    if changes:
        with HISTORY.open("a") as handle:
            for change in changes:
                handle.write(json.dumps(change) + "\n")
    print(f"read {len(records)} departures; {len(changes)} status changes; errors={errors}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
