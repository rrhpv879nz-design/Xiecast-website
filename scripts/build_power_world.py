#!/usr/bin/env python3
"""Build the XiePower world outage snapshot.

The page reads ``data/power/outages-world.json``.  This script keeps that file
current from the utility feeds we have verified.  A country with no public
machine-readable feed is written as a no-open-feed block; it is never filled
with an invented outage.

Feeds:
  GB  UK Power Networks live faults (already written to outages.json)
  IE  ESB Networks PowerCheck (already written to outages.json)
  PT  E-Redes scheduled distribution works (OpenDataSoft)
  BE  Elia transmission component unavailabilities (OpenDataSoft)
  AU  Western Power live outage layer (ArcGIS FeatureServer)
  NZ  Vector unplanned and planned outage area shapes (public map feed)
"""
from __future__ import annotations

import datetime as dt
import json
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FLAT = ROOT / "data" / "power" / "outages.json"
WORLD = ROOT / "data" / "power" / "outages-world.json"
UA = {"User-Agent": "XieCast XiePower refresh (hello@xiecast.com)"}
EREDES = "https://e-redes.opendatasoft.com/api/explore/v2.1/catalog/datasets/network-scheduling-work/records"
ELIA = "https://opendata.elia.be/api/explore/v2.1/catalog/datasets/ods203/records"
EREDES_PAGE = "https://e-redes.opendatasoft.com/explore/dataset/network-scheduling-work/"
ELIA_PAGE = "https://opendata.elia.be/explore/dataset/ods203/"
WESTERN_POWER = "https://services2.arcgis.com/tBLxde4cxSlNUxsM/ArcGIS/rest/services/WP_Outage_Prod/FeatureServer/0/query"
WESTERN_POWER_PAGE = "https://www.westernpower.com.au/outages/"
VECTOR_UNPLANNED = "https://outagereporter.api.vector.co.nz/outagereporter/outages/shapes"
VECTOR_PLANNED = "https://outage-centre.api.vector.co.nz/v1/outages/planned-outages/shapes"
VECTOR_KEY = "o2AGN2LXeYbNvyE5cytNGX9INtcPLfj7"
VECTOR_PLANNED_KEY = "378657d8-674d-4e20-9fcc-4e23fdfdf224"
VECTOR_PAGE = "https://help.vector.co.nz/map"

# Names used by the page.  The no-feed reason is kept short and honest.
COUNTRIES = {
    "GB": "United Kingdom", "IE": "Ireland", "PT": "Portugal", "BE": "Belgium",
    "AE": "United Arab Emirates", "AL": "Albania", "AM": "Armenia", "AR": "Argentina",
    "AT": "Austria", "AU": "Australia", "AZ": "Azerbaijan", "BA": "Bosnia and Herzegovina",
    "BG": "Bulgaria", "BR": "Brazil", "CA": "Canada", "CH": "Switzerland",
    "CL": "Chile", "CO": "Colombia", "CR": "Costa Rica", "CY": "Cyprus",
    "CZ": "Czechia", "DE": "Germany", "DK": "Denmark", "DO": "Dominican Republic",
    "DZ": "Algeria", "EE": "Estonia", "EG": "Egypt", "ES": "Spain",
    "FI": "Finland", "FR": "France", "GE": "Georgia", "GH": "Ghana",
    "GR": "Greece", "GT": "Guatemala", "HR": "Croatia", "HU": "Hungary",
    "IL": "Israel", "IN": "India", "IS": "Iceland", "IT": "Italy",
    "JM": "Jamaica", "JP": "Japan", "KE": "Kenya", "KR": "South Korea",
    "KZ": "Kazakhstan", "LT": "Lithuania", "LU": "Luxembourg", "LV": "Latvia",
    "MA": "Morocco", "MD": "Moldova", "ME": "Montenegro", "MK": "North Macedonia",
    "MT": "Malta", "MX": "Mexico", "NG": "Nigeria", "NL": "Netherlands",
    "NO": "Norway", "NZ": "New Zealand", "PA": "Panama", "PE": "Peru",
    "PL": "Poland", "PR": "Puerto Rico", "RO": "Romania", "RS": "Serbia",
    "SA": "Saudi Arabia", "SE": "Sweden", "SI": "Slovenia", "SK": "Slovakia",
    "TN": "Tunisia", "TR": "Turkey", "TT": "Trinidad and Tobago", "UA": "Ukraine",
    "US": "United States", "UY": "Uruguay", "ZA": "South Africa",
}

REASONS = {
        "BR": "No national public machine-readable outage feed was found. Distributors publish separate maps.",
    "CA": "No national public machine-readable outage feed was found. Provincial utilities publish separate maps.",
    "DE": "No national public live outage feed was found. Distribution network operators publish local maps, but no public machine-readable feed was reachable.",
    "ES": "No public machine-readable live outage feed was found from this host.",
    "FR": "No public machine-readable live outage feed was found from this host. Enedis publishes consumption and continuity data, but no live outage API was reachable.",
    "IN": "No national public machine-readable outage feed was found. State distribution companies publish separate notices.",
    "IT": "No public machine-readable live outage feed was found. E-distribuzione publishes an outage page, but no public API was reachable.",
    "JP": "No national public machine-readable outage feed was found. Regional utilities publish separate maps.",
    "NL": "Enexis, Liander and Stedin publish outage maps, but no public machine-readable outage feed was reachable.",
    "NO": "Elvia publishes an outage map, but no public machine-readable outage feed was reachable.",
        "US": "No single national public machine-readable outage feed was found. Utilities publish separate maps.",
}


def fetch_json(url: str, timeout: int = 30, headers: dict | None = None):
    request = urllib.request.Request(url, headers={**UA, **(headers or {})})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return json.load(response)


def number(value) -> int:
    try:
        return int(float(value or 0))
    except (TypeError, ValueError):
        return 0


def when(value: str) -> str:
    return value or ""


def parse_dt(value: str):
    text = str(value or "").replace("Z", "+00:00")
    if not text:
        return None
    try:
        parsed = dt.datetime.fromisoformat(text)
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=dt.timezone.utc)


def current_or_future(row: dict, now: dt.datetime) -> bool:
    start = parse_dt(row.get("started_local"))
    end = parse_dt(row.get("estimated_restore_local"))
    if end and end < now - dt.timedelta(hours=1):
        return False
    if start and start > now + dt.timedelta(days=90):
        return False
    return True


def polygon_centroid(geometry: dict):
    geometry = geometry or {}
    rings = geometry.get("rings") or []
    if not rings and geometry.get("coordinates"):
        rings = [geometry["coordinates"][0]]
    if not rings:
        return None, None
    points = [point for point in rings[0] if len(point) >= 2]
    if not points:
        return None, None
    return sum(p[1] for p in points) / len(points), sum(p[0] for p in points) / len(points)


def western_power_outages() -> list[dict]:
    query = urllib.parse.urlencode({
        "where": "1=1",
        "outFields": "*",
        "returnGeometry": "true",
        "outSR": "4326",
        "f": "json",
        "resultRecordCount": "2000",
    })
    payload = fetch_json(f"{WESTERN_POWER}?{query}")
    rows = []
    now = dt.datetime.now(dt.timezone.utc)
    perth = dt.timezone(dt.timedelta(hours=8))
    for item in payload.get("features") or []:
        attrs = item.get("attributes") or {}
        start = attrs.get("OUTAGESTARTTIME") or ""
        end = attrs.get("ESTIMATEDRESTORATIONTIME") or ""
        try:
            start_dt = dt.datetime.strptime(start, "%d/%m/%Y %I:%M %p").replace(tzinfo=perth)
        except ValueError:
            start_dt = None
        try:
            end_dt = dt.datetime.strptime(end, "%d/%m/%Y %I:%M %p").replace(tzinfo=perth)
        except ValueError:
            end_dt = None
        if end_dt and end_dt < now - dt.timedelta(hours=1):
            continue
        planned = str(attrs.get("PLANNEDOUTAGE") or "").strip().lower().startswith("planned")
        if not planned and start_dt and start_dt > now + dt.timedelta(hours=1):
            continue
        lat, lon = polygon_centroid(item.get("geometry") or {})
        row = {
            "id": "westernpower:" + str(attrs.get("INCIDENTREF") or attrs.get("OBJECTID") or ""),
            "network": "Western Power",
            "country": "AU",
            "country_name": "Australia",
            "type": "planned" if planned else "unplanned",
            "status": "active",
            "lat": lat,
            "lon": lon,
            "location": attrs.get("AFFECTED_AREA") or "Location not published",
            "location_precision": "suburb list and polygon centroid; Western Australia",
            "postcodes": "",
            "customers": number(attrs.get("NOCUSTOMERSIMPACTED")),
            "customers_note": "Customers impacted as published by Western Power.",
            "started_local": start_dt.isoformat() if start_dt else start,
            "estimated_restore_local": end_dt.isoformat() if end_dt else end,
            "message": "Outage published by Western Power.",
            "source": "Western Power",
            "source_url": WESTERN_POWER_PAGE,
            "dataset": WESTERN_POWER,
            "fetched_utc": now.isoformat().replace("+00:00", "Z"),
        }
        if current_or_future(row, now):
            rows.append(row)
    return rows


def vector_outages() -> list[dict]:
    rows = []
    now = dt.datetime.now(dt.timezone.utc)
    for label, url, key, kind in (
        ("Unplanned", VECTOR_UNPLANNED, VECTOR_KEY, "unplanned"),
        ("Planned", VECTOR_PLANNED, VECTOR_PLANNED_KEY, "planned"),
    ):
        payload = fetch_json(url, headers={"apikey": key, "Origin": "https://help.vector.co.nz"})
        for index, item in enumerate(payload.get("features") or []):
            lat, lon = polygon_centroid(item.get("geometry") or {})
            props = item.get("properties") or {}
            rows.append({
                "id": f"vector:{kind}:{index}:{props.get('switchingProposalNumbers') or ''}",
                "network": "Vector",
                "country": "NZ",
                "country_name": "New Zealand",
                "type": kind,
                "status": "active",
                "lat": lat,
                "lon": lon,
                "location": "Outage area published by Vector",
                "location_precision": "polygon centroid; Vector publishes the area, not a street address",
                "postcodes": "",
                "customers": None,
                "customers_note": "Vector's shape feed does not publish a customer count.",
                "started_local": "",
                "estimated_restore_local": "",
                "message": "Outage area published by Vector; the shape feed does not include restoration time.",
                "source": "Vector",
                "source_url": VECTOR_PAGE,
                "dataset": url,
                "fetched_utc": now.isoformat().replace("+00:00", "Z"),
            })
    return rows


def erededs_outages() -> list[dict]:
    query = urllib.parse.urlencode({"limit": 100, "order_by": "startdatetime desc"})
    payload = fetch_json(f"{EREDES}?{query}")
    rows = []
    now = dt.datetime.now(dt.timezone.utc)
    for item in payload.get("results") or []:
        start = when(item.get("startdatetime"))
        end = when(item.get("enddatetime"))
        location = ", ".join(part for part in (item.get("parish"), item.get("municipality")) if part)
        row = {
            "id": "eredes:" + str(item.get("zipcode") or "") + ":" + str(start),
            "network": "E-Redes",
            "country": "PT",
            "country_name": "Portugal",
            "type": "planned",
            "status": "scheduled",
            "lat": None,
            "lon": None,
            "location": location or "Location not published",
            "location_precision": "municipality and parish only; E-Redes publishes no coordinates",
            "postcodes": item.get("zipcode") or "",
            "customers": None,
            "customers_note": "Customer count not published by E-Redes.",
            "started_local": start,
            "estimated_restore_local": end,
            "message": "Scheduled interruption published by E-Redes.",
            "source": "E-Redes scheduled works",
            "source_url": EREDES_PAGE,
            "dataset": EREDES,
            "fetched_utc": dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        }
        if current_or_future(row, now):
            rows.append(row)
    return rows


def elia_outages() -> list[dict]:
    query = urllib.parse.urlencode({"limit": 100, "where": 'outagestatus="Active"', "order_by": "startdatetime desc"})
    payload = fetch_json(f"{ELIA}?{query}")
    rows = []
    now = dt.datetime.now(dt.timezone.utc)
    for item in payload.get("results") or []:
        row = {
            "id": "elia:" + str(item.get("id") or ""),
            "network": "Elia",
            "country": "BE",
            "country_name": "Belgium",
            "type": "planned",
            "status": "active",
            "lat": None,
            "lon": None,
            "location": item.get("assetlocation") or item.get("assetname") or "Location not published",
            "location_precision": "transmission-grid asset; no customer coordinates",
            "postcodes": "",
            "customers": None,
            "customers_note": "Transmission-grid component; customer count not published.",
            "started_local": when(item.get("startdatetime")),
            "estimated_restore_local": when(item.get("enddatetime")),
            "message": "Transmission-grid component unavailability published by Elia.",
            "source": "Elia",
            "source_url": ELIA_PAGE,
            "dataset": ELIA,
            "fetched_utc": dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        }
        if current_or_future(row, now):
            rows.append(row)
    return rows


def load_flat() -> tuple[list[dict], list[dict], str]:
    if not FLAT.exists():
        return [], [], ""
    data = json.loads(FLAT.read_text())
    return data.get("outages") or [], data.get("sources") or [], data.get("generated_utc") or ""


def build() -> dict:
    flat_outages, flat_sources, generated = load_flat()
    sources = [dict(source) for source in flat_sources]
    outages = [dict(row) for row in flat_outages]
    errors = []
    for name, reader, page, coverage, code, dataset in (
        ("E-Redes", erededs_outages, EREDES_PAGE, "Portugal mainland distribution network; scheduled works only", "PT", EREDES),
        ("Elia", elia_outages, ELIA_PAGE, "Belgian transmission grid component unavailabilities", "BE", ELIA),
        ("Western Power", western_power_outages, WESTERN_POWER_PAGE, "Western Australia distribution network", "AU", WESTERN_POWER),
        ("Vector", vector_outages, VECTOR_PAGE, "Auckland and Vector electricity network; area shapes only", "NZ", VECTOR_UNPLANNED),
    ):
        try:
            rows = reader()
            outages.extend(rows)
            sources.append({
                "name": name,
                "country": code,
                "coverage": coverage,
                "url": page,
                "dataset": dataset,
                "count": len(rows),
            })
        except Exception as exc:
            errors.append(f"{name}: {exc}")
    now = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
    countries = []
    for code, name in COUNTRIES.items():
        rows = [row for row in outages if row.get("country") == code]
        country_sources = [source for source in sources if source.get("country") == code]
        if country_sources:
            countries.append({
                "code": code,
                "name": name,
                "has_feed": True,
                "coverage": " ".join(str(source.get("coverage") or "") for source in country_sources).strip(),
                "data_fetched_utc": now,
                "counts": {
                    "total": len(rows),
                    "planned": sum(1 for row in rows if row.get("type") == "planned"),
                    "unplanned": sum(1 for row in rows if row.get("type") == "unplanned"),
                    "customers_affected": sum(number(row.get("customers")) for row in rows),
                    "mapped": sum(1 for row in rows if row.get("lat") is not None and row.get("lon") is not None),
                },
                "outages": rows,
                "sources": country_sources,
            })
        else:
            countries.append({
                "code": code,
                "name": name,
                "has_feed": False,
                "coverage": "No public machine-readable live outage feed verified.",
                "checked_utc": now,
                "counts": {"total": 0, "planned": 0, "unplanned": 0, "customers_affected": 0, "mapped": 0},
                "outages": [],
                "sources": [],
                "reason": REASONS.get(code, "No public machine-readable live outage feed was found from this host."),
            })
    countries.sort(key=lambda item: (not item["has_feed"], item["name"]))
    return {
        "schema": 1,
        "kind": "power_outages_world",
        "board": "XiePower world outage board",
        "register": "Utility and TSO feeds, shown with the source's own words.",
        "generated_utc": now,
        "status": "partial" if errors else "ok",
        "note": "This is not a complete world list. Only countries with a verified public machine-readable feed have outage rows. Countries without a feed are shown as no-open-feed blocks; no outage is invented.",
        "coverage": f"Worldwide country blocks. {sum(1 for c in countries if c['has_feed'])} countries have verified public feeds. The remaining country blocks state that no public machine-readable feed was verified. This is not a national warning service.",
        "source_note": "A row is only written when the utility or TSO publishes it. Planned works are marked planned. A country with no accessible open feed is listed as no open feed; no outage is invented.",
        "attribution": "Data: UK Power Networks, ESB Networks, E-Redes, Elia, Western Power and Vector, as published. XieCast is not affiliated with or endorsed by these networks.",
        "counts": {
            "total_outages": len(outages),
            "planned": sum(1 for row in outages if row.get("type") == "planned"),
            "unplanned": sum(1 for row in outages if row.get("type") == "unplanned"),
            "customers_affected": sum(number(row.get("customers")) for row in outages),
            "mapped": sum(1 for row in outages if row.get("lat") is not None and row.get("lon") is not None),
            "countries_with_data": sum(1 for c in countries if c["has_feed"]),
            "countries_no_open_feed": sum(1 for c in countries if not c["has_feed"]),
            "countries_total": len(countries),
            "sources_named": len(sources),
        },
        "sources": sources,
        "errors": errors,
        "countries": countries,
        "outages": outages,
    }


def main() -> int:
    data = build()
    WORLD.parent.mkdir(parents=True, exist_ok=True)
    WORLD.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n")
    print(f"{WORLD} written: {len(data['outages'])} outages, {data['counts']['countries_with_data']} feeds, {data['counts']['countries_no_open_feed']} no-feed blocks")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
