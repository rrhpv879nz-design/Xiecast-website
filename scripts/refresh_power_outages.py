#!/usr/bin/env python3
"""Build the XiePower live outage snapshot.

Two utility feeds are read directly:

* UK Power Networks publishes its live faults as an OpenDataSoft dataset.
* ESB Networks PowerCheck publishes the Republic of Ireland list and a detail
  record for each outage.

Both are utility feeds, not a national warning service. The file keeps the
source time as published and adds a UTC fetch time. A feed that fails is named
in ``errors``; the other feed is still written.
"""
from __future__ import annotations

import concurrent.futures
import datetime as dt
import json
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "power" / "outages.json"
UA = {"User-Agent": "XieCast XiePower refresh (hello@xiecast.com)"}
UKPN = "https://ukpowernetworks.opendatasoft.com/api/explore/v2.1/catalog/datasets/ukpn-live-faults/records"
ESB = "https://api.esb.ie/esbn/powercheck/v1.0/Outages"
# Public key used by the ESB PowerCheck map page. It is not a private secret.
ESB_KEY = "f713e48af3a746bbb1b110ab69113960"
UKPN_SOURCE = "https://www.ukpowernetworks.co.uk/power-cut/map"
ESB_SOURCE = "https://powercheck.esbnetworks.ie/"


def fetch_json(url: str, headers: dict | None = None, timeout: int = 30):
    request = urllib.request.Request(url, headers={**UA, **(headers or {})})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return json.load(response)


def number(value) -> int:
    try:
        return int(float(value or 0))
    except (TypeError, ValueError):
        return 0


def ukpn_outages() -> tuple[list[dict], dict]:
    query = urllib.parse.urlencode({"limit": 100, "order_by": "creationdatetime desc"})
    payload = fetch_json(f"{UKPN}?{query}")
    rows = payload.get("results") or []
    outages = []
    for row in rows:
        kind = str(row.get("powercuttype") or "")
        if kind in ("Restored", "Multiple"):
            continue
        if number(row.get("statusid")) == 5:
            continue
        point = row.get("geopoint") or {}
        lat, lon = point.get("lat"), point.get("lon")
        outage_type = "unplanned" if kind == "Unplanned" else "planned"
        outages.append({
            "id": "ukpn:" + str(row.get("incidentreference") or ""),
            "network": "UK Power Networks",
            "country": "GB",
            "type": outage_type,
            "status": "active",
            "lat": float(lat) if lat is not None else None,
            "lon": float(lon) if lon is not None else None,
            "location": row.get("operatingzone") or row.get("postcodesaffected") or "Location not published",
            "postcodes": row.get("postcodesaffected") or "",
            "customers": number(row.get("nocustomeraffected")),
            "started_local": row.get("creationdatetime") or row.get("receiveddate") or "",
            "estimated_restore_local": row.get("estimatedrestorationdate") or row.get("incidenttypetbcestimatedfriendlydescription") or "",
            "message": row.get("mainmessage") or row.get("incidentcategorycustomerfriendlydescription") or "",
            "source": "UK Power Networks live faults",
            "source_url": UKPN_SOURCE,
            "fetched_utc": dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        })
    return outages, {
        "name": "UK Power Networks",
        "country": "GB",
        "coverage": "London, South East and East of England",
        "url": UKPN_SOURCE,
        "dataset": UKPN,
        "count": len(outages),
    }


def esb_detail(outage_id: str) -> dict:
    return fetch_json(f"{ESB}/{outage_id}/", {"API-Subscription-Key": ESB_KEY}, timeout=20)


def esb_outages() -> tuple[list[dict], dict]:
    payload = fetch_json(ESB, {"API-Subscription-Key": ESB_KEY})
    items = [item for item in (payload.get("outageMessage") or []) if item.get("t") in ("Fault", "Planned")]
    details: dict[str, dict] = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        future_map = {pool.submit(esb_detail, str(item.get("i"))): item for item in items}
        for future in concurrent.futures.as_completed(future_map):
            item = future_map[future]
            try:
                details[str(item.get("i"))] = future.result()
            except Exception:
                details[str(item.get("i"))] = {}
    outages = []
    for item in items:
        outage_id = str(item.get("i"))
        detail = details.get(outage_id) or {}
        point = detail.get("point") or item.get("p") or {}
        coords = str(point.get("c") or "").split(",")
        lat = lon = None
        if len(coords) == 2:
            try:
                lat, lon = float(coords[0]), float(coords[1])
            except ValueError:
                pass
        outage_type = "unplanned" if item.get("t") == "Fault" else "planned"
        outages.append({
            "id": "esb:" + outage_id,
            "network": "ESB Networks",
            "country": "IE",
            "type": outage_type,
            "status": "active",
            "lat": lat,
            "lon": lon,
            "location": detail.get("location") or detail.get("plannerGroup") or "Location not published",
            "postcodes": "",
            "customers": number(detail.get("numCustAffected")),
            "started_local": detail.get("startTime") or "",
            "estimated_restore_local": detail.get("estRestoreTime") or "",
            "message": detail.get("statusMessage") or "",
            "source": "ESB Networks PowerCheck",
            "source_url": ESB_SOURCE,
            "fetched_utc": dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        })
    return outages, {
        "name": "ESB Networks",
        "country": "IE",
        "coverage": "Republic of Ireland; outages affecting more than ten properties",
        "url": ESB_SOURCE,
        "dataset": ESB,
        "count": len(outages),
    }


def main() -> int:
    outages: list[dict] = []
    sources: list[dict] = []
    errors: list[str] = []
    for name, reader in (("UK Power Networks", ukpn_outages), ("ESB Networks", esb_outages)):
        try:
            rows, source = reader()
            outages.extend(rows)
            sources.append(source)
        except Exception as exc:
            errors.append(f"{name}: {exc}")
    if not sources:
        print("No power feed could be read: " + "; ".join(errors))
        return 1
    outages.sort(key=lambda row: (row["type"] != "unplanned", -row["customers"], row["network"]))
    mapped = sum(1 for row in outages if row.get("lat") is not None and row.get("lon") is not None)
    generated = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
    result = {
        "board": "XiePower live outages",
        "register": "Utility feeds, shown with the source's own words.",
        "generated_utc": generated,
        "status": "ok" if not errors else "partial",
        "coverage": "UK Power Networks: London, South East and East of England. ESB Networks: Republic of Ireland.",
        "source_note": "Only outages affecting more than ten properties are shown by ESB Networks. UK Power Networks publishes live faults for its own area. This is not a complete list for Great Britain, Ireland or the world.",
        "attribution": "Data: UK Power Networks live faults and ESB Networks PowerCheck. XieCast is not affiliated with or endorsed by either network.",
        "counts": {
            "total": len(outages),
            "unplanned": sum(1 for row in outages if row["type"] == "unplanned"),
            "planned": sum(1 for row in outages if row["type"] == "planned"),
            "customers_affected": sum(row["customers"] for row in outages),
            "mapped": mapped,
        },
        "sources": sources,
        "errors": errors,
        "outages": outages,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(result, ensure_ascii=False, indent=1) + "\n")
    print(f"{OUT} written: {len(outages)} active outages, {mapped} mapped")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
