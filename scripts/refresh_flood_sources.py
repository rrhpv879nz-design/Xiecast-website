#!/usr/bin/env python3
"""Check national flood sources and write data/flood-watch.json.

The alert list only contains what a source actually published. A source that
is blocked, manual or has no active flood is recorded with that status. The
river watch is a GloFAS model, not a warning.
"""
from __future__ import annotations

import concurrent.futures
import datetime as dt
import json
import math
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "flood-watch.json"
NOW = dt.datetime.now(dt.timezone.utc)
STAMP = NOW.replace(microsecond=0).isoformat().replace("+00:00", "Z")
HEADERS = {"User-Agent": "XieCast flood source reader (https://xiecast.com)"}
NWS = "https://api.weather.gov/alerts/active?status=actual&message_type=alert"
CANADA = "https://api.weather.gc.ca/collections/weather-alerts/items?f=json&limit=1000"
EA = "https://environment.data.gov.uk/flood-monitoring/id/floods"
IRELAND = "https://prodapi.metweb.ie/warnings"
GDACS = "https://www.gdacs.org/gdacsapi/api/events/geteventlist/MAP"
FLOOD = "https://flood-api.open-meteo.com/v1/flood"

SOURCES = [
    {"id": "us-nws", "country": "United States", "agency": "NOAA National Weather Service", "url": "https://www.weather.gov/", "api": NWS, "kind": "official warning polygons"},
    {"id": "ca-eccc", "country": "Canada", "agency": "Environment and Climate Change Canada", "url": "https://weather.gc.ca/", "api": CANADA, "kind": "official warning polygons"},
    {"id": "gb-ea", "country": "England", "agency": "Environment Agency", "url": "https://www.gov.uk/check-flooding", "api": EA, "kind": "official warning polygons"},
    {"id": "ie-met", "country": "Ireland", "agency": "Met Éireann", "url": "https://www.met.ie/", "api": IRELAND, "kind": "weather warnings; flood maps are on floodinfo.ie"},
    {"id": "global-gdacs", "country": "Global", "agency": "GDACS / European Commission JRC", "url": "https://www.gdacs.org/", "api": GDACS + "?eventtype=FL&fromDate=" + (NOW.date() - dt.timedelta(days=7)).isoformat() + "&toDate=" + NOW.date().isoformat(), "kind": "global flood events"},
    {"id": "global-glofas", "country": "Global", "agency": "Copernicus GloFAS via Open-Meteo", "url": "https://open-meteo.com/en/docs/flood-api", "api": FLOOD, "kind": "river-flow model, not a warning"},
    {"id": "gb-sepa", "country": "Scotland", "agency": "Scottish Environment Protection Agency", "url": "https://www.sepa.org.uk/", "api": "", "kind": "manual: no public JSON found"},
    {"id": "gb-nrw", "country": "Wales", "agency": "Natural Resources Wales", "url": "https://naturalresources.wales/", "api": "", "kind": "manual: no public JSON found"},
    {"id": "gb-ni", "country": "Northern Ireland", "agency": "DAERA / DfI Rivers", "url": "https://www.daera-ni.gov.uk/", "api": "", "kind": "manual: no public JSON found"},
    {"id": "th-tmd", "country": "Thailand", "agency": "Thai Meteorological Department", "url": "https://www.tmd.go.th/", "api": "", "kind": "manual: warning page"},
    {"id": "th-thaiwater", "country": "Thailand", "agency": "ThaiWater / Hydro-Informatics Institute", "url": "https://www.thaiwater.net/", "api": "", "kind": "manual: flood and water map"},
    {"id": "th-ddpm", "country": "Thailand", "agency": "Department of Disaster Prevention and Mitigation", "url": "https://www.disaster.go.th/", "api": "", "kind": "manual: flood reports"},
    {"id": "th-rid", "country": "Thailand", "agency": "Royal Irrigation Department", "url": "https://www.rid.go.th/", "api": "", "kind": "manual: river and dam data"},
    {"id": "br-cemaden", "country": "Brazil", "agency": "CEMADEN", "url": "https://www.cemaden.gov.br/", "api": "", "kind": "manual: landslide and flood monitoring"},
    {"id": "br-inmet", "country": "Brazil", "agency": "INMET", "url": "https://portal.inmet.gov.br/", "api": "https://apitempo.inmet.gov.br/alertas", "kind": "blocked from this host"},
    {"id": "pe-senamhi", "country": "Peru", "agency": "SENAMHI", "url": "https://www.senamhi.gob.pe/", "api": "", "kind": "manual: warnings"},
    {"id": "ec-inamhi", "country": "Ecuador", "agency": "INAMHI", "url": "https://www.inamhi.gob.ec/", "api": "", "kind": "manual: warnings"},
    {"id": "au-bom", "country": "Australia", "agency": "Bureau of Meteorology", "url": "https://www.bom.gov.au/", "api": "https://api.weather.bom.gov.au/v1/warnings", "kind": "blocked from this host (HTTP 403)"},
    {"id": "jp-jma", "country": "Japan", "agency": "Japan Meteorological Agency", "url": "https://www.jma.go.jp/bosai/warning/", "api": "https://www.jma.go.jp/bosai/warning/data/warning/map.json", "kind": "raw warning map; area geometry needs a separate join"},
    {"id": "in-imd", "country": "India", "agency": "India Meteorological Department", "url": "https://mausam.imd.gov.in/", "api": "", "kind": "manual: warnings"},
    {"id": "ph-pagasa", "country": "Philippines", "agency": "PAGASA", "url": "https://www.pagasa.dost.gov.ph/", "api": "", "kind": "manual: warnings"},
    {"id": "id-bmkg", "country": "Indonesia", "agency": "BMKG", "url": "https://www.bmkg.go.id/", "api": "", "kind": "manual: warnings"},
    {"id": "bd-bmd", "country": "Bangladesh", "agency": "Bangladesh Meteorological Department", "url": "https://live4.bmd.gov.bd/", "api": "", "kind": "manual: warnings"},
    {"id": "za-saws", "country": "South Africa", "agency": "South African Weather Service", "url": "https://www.weathersa.co.za/", "api": "", "kind": "manual: warnings"},
    {"id": "ar-smn", "country": "Argentina", "agency": "Servicio Meteorológico Nacional", "url": "https://www.smn.gob.ar/", "api": "", "kind": "manual: warnings"},
    {"id": "cl-dmc", "country": "Chile", "agency": "Dirección Meteorológica de Chile", "url": "https://www.meteochile.gob.cl/", "api": "", "kind": "manual: warnings"},
    {"id": "co-ideam", "country": "Colombia", "agency": "IDEAM", "url": "https://www.ideam.gov.co/", "api": "", "kind": "manual: warnings"},
    {"id": "mx-conagua", "country": "Mexico", "agency": "CONAGUA / SMN", "url": "https://smn.conagua.gob.mx/", "api": "", "kind": "manual: warnings"},
    {"id": "cn-cma", "country": "China", "agency": "China Meteorological Administration", "url": "https://www.cma.gov.cn/", "api": "", "kind": "manual: warnings"},
    {"id": "tw-cwa", "country": "Taiwan", "agency": "Central Weather Administration", "url": "https://www.cwa.gov.tw/", "api": "", "kind": "manual: warnings"},
    {"id": "kr-kma", "country": "South Korea", "agency": "Korea Meteorological Administration", "url": "https://www.kma.go.kr/", "api": "", "kind": "manual: warnings"},
    {"id": "vn-vnmha", "country": "Vietnam", "agency": "Vietnam Meteorological and Hydrological Administration", "url": "https://www.vnmha.gov.vn/", "api": "", "kind": "manual: warnings"},
    {"id": "pk-pmd", "country": "Pakistan", "agency": "Pakistan Meteorological Department", "url": "https://www.pmd.gov.pk/", "api": "", "kind": "manual: warnings"},
    {"id": "ng-nimet", "country": "Nigeria", "agency": "NiMet", "url": "https://nimet.gov.ng/", "api": "", "kind": "manual: warnings"},
    {"id": "ke-met", "country": "Kenya", "agency": "Kenya Meteorological Department", "url": "https://meteo.go.ke/", "api": "", "kind": "manual: warnings"},
]


def get(url, timeout=35):
    request = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return response.status, json.loads(response.read().decode("utf-8", "replace"))


def fetch(url, timeout=35):
    last = None
    for _ in range(2):
        try:
            return get(url, timeout)
        except Exception as exc:  # noqa: BLE001
            last = exc
    raise last


def flood_words(*values):
    return any("flood" in str(value or "").lower() for value in values)


def nws_alerts(errors):
    try:
        _, data = fetch(NWS, 55)
    except Exception as exc:  # noqa: BLE001
        errors.append("NWS: %s" % exc)
        return [], "error"
    rows = []
    for feature in data.get("features", []):
        props = feature.get("properties") or {}
        if not flood_words(props.get("event"), props.get("headline")):
            continue
        if not feature.get("geometry"):
            continue
        rows.append({
            "source": "NOAA NWS",
            "country": "United States",
            "event": props.get("event"),
            "severity": props.get("severity"),
            "area": props.get("areaDesc"),
            "headline": props.get("headline"),
            "description": (props.get("description") or "")[:600],
            "expires": props.get("expires") or props.get("ends"),
            "url": props.get("@id"),
            "geometry": feature.get("geometry"),
        })
    return rows, "working"


def canada_alerts(errors):
    try:
        _, data = fetch(CANADA, 55)
    except Exception as exc:  # noqa: BLE001
        errors.append("Canada ECCC: %s" % exc)
        return [], "error"
    rows = []
    for feature in data.get("features", []):
        props = feature.get("properties") or {}
        if not flood_words(props.get("alert_name_en"), props.get("alert_short_name_en"), props.get("alert_text_en")):
            continue
        if not feature.get("geometry"):
            continue
        rows.append({
            "source": "ECCC Canada",
            "country": "Canada",
            "event": props.get("alert_name_en"),
            "severity": props.get("risk_colour_en") or props.get("alert_type"),
            "area": props.get("feature_name_en") or props.get("area_name_en"),
            "headline": props.get("alert_short_name_en"),
            "description": (props.get("alert_text_en") or "")[:600],
            "expires": props.get("expiration_datetime"),
            "url": "https://weather.gc.ca/",
            "geometry": feature.get("geometry"),
        })
    return rows, "working"


def ea_alerts(errors):
    try:
        _, data = fetch(EA, 45)
    except Exception as exc:  # noqa: BLE001
        errors.append("Environment Agency: %s" % exc)
        return [], "error"
    active = [x for x in data.get("items", []) if int(x.get("severityLevel") or 4) <= 3]
    rows = []
    for item in active:
        rows.append({
            "source": "Environment Agency",
            "country": "England",
            "event": "Flood warning" if int(item.get("severityLevel") or 4) <= 2 else "Flood alert",
            "severity": item.get("severity"),
            "area": item.get("description"),
            "headline": item.get("description"),
            "description": (item.get("message") or "").strip()[:600],
            "expires": item.get("timeSeverityChanged"),
            "url": item.get("@id"),
            "geometry": None,
            "lat": None,
            "lon": None,
        })
    return rows, "working"


def ireland_alerts(errors):
    try:
        _, data = fetch(IRELAND, 45)
    except Exception as exc:  # noqa: BLE001
        errors.append("Met Éireann: %s" % exc)
        return [], "error"
    rows = []
    for group in ("weather", "marine"):
        for item in (data.get("warnings") or {}).get(group, []):
            text = " ".join(str(item.get(k) or "") for k in ("headline", "description", "types"))
            if not any(word in text.lower() for word in ("rain", "flood", "storm")):
                continue
            rows.append({
                "source": "Met Éireann",
                "country": "Ireland",
                "event": item.get("headline") or item.get("type"),
                "severity": item.get("level"),
                "area": "Ireland",
                "headline": item.get("headline"),
                "description": (item.get("description") or "")[:600],
                "expires": item.get("expiry"),
                "url": "https://www.met.ie/warnings",
                "geometry": None,
                "lat": None,
                "lon": None,
            })
    return rows, "working"


def gdacs_alerts(errors):
    url = GDACS + "?" + urllib.parse.urlencode({
        "eventtype": "FL",
        "fromDate": (NOW.date() - dt.timedelta(days=7)).isoformat(),
        "toDate": NOW.date().isoformat(),
    })
    try:
        _, data = fetch(url, 55)
    except Exception as exc:  # noqa: BLE001
        errors.append("GDACS: %s" % exc)
        return [], "error"
    rows = []
    for feature in data.get("features", []):
        props = feature.get("properties") or {}
        if props.get("iscurrent") != "true":
            continue
        coords = (feature.get("geometry") or {}).get("coordinates") or []
        rows.append({
            "source": "GDACS",
            "country": props.get("country"),
            "event": props.get("name") or "Flood",
            "severity": props.get("alertlevel"),
            "area": props.get("country"),
            "headline": props.get("htmldescription"),
            "description": (props.get("description") or "")[:600],
            "expires": props.get("todate"),
            "url": (props.get("url") or {}).get("report"),
            "geometry": feature.get("geometry"),
            "lat": coords[1] if len(coords) > 1 else None,
            "lon": coords[0] if len(coords) > 0 else None,
        })
    return rows, "working"


def river_watch(errors):
    grid = [(lat, lon) for lat in range(-80, 81, 10) for lon in range(-180, 180, 10)]
    rows = []
    for start in range(0, len(grid), 45):
        group = grid[start:start + 45]
        params = {
            "latitude": ",".join(str(x[0]) for x in group),
            "longitude": ",".join(str(x[1]) for x in group),
            "timezone": "UTC",
            "daily": "river_discharge_max,river_discharge_p75",
            "forecast_days": 7,
        }
        try:
            _, data = fetch(FLOOD + "?" + urllib.parse.urlencode(params), 45)
        except Exception as exc:  # noqa: BLE001
            errors.append("GloFAS: %s" % exc)
            continue
        if isinstance(data, dict):
            data = [data]
        for (lat, lon), item in zip(group, data):
            daily = item.get("daily") or {}
            peak_values = [v for v in (daily.get("river_discharge_max") or []) if v is not None]
            normal_values = [v for v in (daily.get("river_discharge_p75") or []) if v is not None]
            peak = max(peak_values) if peak_values else None
            normal = max(normal_values) if normal_values else None
            if peak is None or not normal or normal <= 0:
                continue
            ratio = peak / normal
            if ratio < 2:
                continue
            rows.append({"lat": lat, "lon": lon, "peak_m3s": round(peak, 2), "p75_m3s": round(normal, 2), "ratio": round(ratio, 2)})
    rows.sort(key=lambda x: x["ratio"], reverse=True)
    return rows[:60]


def source_rows(statuses, counts, errors):
    rows = []
    for source in SOURCES:
        status = statuses.get(source["id"], "manual")
        if not source.get("api") and status == "manual":
            note = source["kind"]
        else:
            note = source["kind"]
        if status == "error":
            note = "fetch failed: " + (errors[-1] if errors else "unknown")
        rows.append({
            "id": source["id"], "country": source["country"], "agency": source["agency"],
            "url": source["url"], "api": source.get("api"), "kind": source["kind"],
            "status": status, "alerts": counts.get(source["id"], 0), "note": note,
            "checked_utc": STAMP,
        })
    return rows


def main():
    errors = []
    alerts = []
    statuses = {}
    counts = {}
    for source_id, fn in (("us-nws", nws_alerts), ("ca-eccc", canada_alerts), ("gb-ea", ea_alerts), ("ie-met", ireland_alerts), ("global-gdacs", gdacs_alerts)):
        rows, status = fn(errors)
        statuses[source_id] = status
        counts[source_id] = len(rows)
        alerts.extend(rows)
    rivers = river_watch(errors)
    statuses["global-glofas"] = "working" if rivers else "error"
    counts["global-glofas"] = len(rivers)
    payload = {
        "generated_utc": STAMP,
        "note": "Official flood and rain warnings where a public feed answered, plus a global river-flow model. A blank list is not a claim that no flood exists.",
        "alerts": alerts,
        "river_watch": rivers,
        "sources": source_rows(statuses, counts, errors),
        "errors": errors,
    }
    OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n")
    print(f"wrote {OUT}: {len(alerts)} alerts, {len(rivers)} river-watch points, {len(errors)} errors")


if __name__ == "__main__":
    main()
