"""Build the camera registry: who publishes stills openly, and on what terms.

Only networks whose images are published for public use go in here, and each
entry records where the terms live. The registry is the inventory; it is not a
claim that every camera is useful for weather.
"""

from __future__ import annotations

import datetime as dt
import json
import re
import sys
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "cameras.json"

UA = {"User-Agent": "XieCast camera registry (public data)"}


def get(url: str, timeout: int = 40) -> bytes:
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def tfl_cameras() -> list[dict]:
    """Every object in the Transport for London jam-camera bucket."""
    base = "https://s3-eu-west-1.amazonaws.com/jamcams.tfl.gov.uk"
    token, keys = None, []
    while True:
        q = {"list-type": "2", "max-keys": "1000"}
        if token:
            q["continuation-token"] = token
        url = base + "?" + urllib.parse.urlencode(q)
        root = ET.fromstring(get(url))
        ns = {"s": "http://s3.amazonaws.com/doc/2006-03-01/"}
        for item in root.findall("s:Contents", ns):
            key = item.findtext("s:Key", default="", namespaces=ns)
            if key.endswith(".jpg"):
                keys.append({
                    "id": key[:-4],
                    "last_modified": item.findtext("s:LastModified", default="", namespaces=ns),
                    "bytes": int(item.findtext("s:Size", default="0", namespaces=ns) or 0),
                })
        if root.findtext("s:IsTruncated", namespaces=ns) != "true":
            break
        token = root.findtext("s:NextContinuationToken", namespaces=ns)
        if not token:
            break
    return [{
        "id": c["id"],
        "name": "TfL jam camera " + c["id"],
        "image_url": f"{base}/{c['id']}.jpg",
        "last_modified": c["last_modified"],
        "bytes": c["bytes"],
    } for c in keys]


def caltrans_cameras() -> list[dict]:
    """California Department of Transportation closed-circuit cameras."""
    out = []
    for district in range(1, 13):
        url = f"https://cwwp2.dot.ca.gov/data/d{district}/cctv/cctvStatusD{district:02d}.json"
        try:
            data = json.loads(get(url))
        except Exception:
            continue
        for row in data.get("data", []):
            cam = row.get("cctv", {})
            loc = cam.get("location", {})
            img = (cam.get("imageData") or {}).get("static", {}).get("currentImageURL")
            if not img:
                continue
            out.append({
                "id": f"caltrans-d{district}-{cam.get('index')}",
                "name": " · ".join(x for x in [loc.get("locationName"), loc.get("nearbyPlace")]
                                   if isinstance(x, str) and x)[:120] or f"Caltrans D{district} camera",
                "image_url": img,
                "route": loc.get("route"),
                "direction": loc.get("direction"),
                "latitude": loc.get("latitude"),
                "longitude": loc.get("longitude"),
                "last_modified": (cam.get("recordTimestamp") or {}).get("recordDate"),
            })
    return out


def drivebc_cameras() -> list[dict]:
    """British Columbia Ministry of Transportation — DriveBC highway cameras."""
    data = json.loads(get("https://www.drivebc.ca/api/webcams/"))
    out = []
    for cam in data:
        img = (cam.get("links") or {}).get("imageDisplay")
        if not img:
            continue
        coords = (cam.get("location") or {}).get("coordinates") or [None, None]
        out.append({
            "id": f"drivebc-{cam['id']}",
            "name": (cam.get("caption_override") or cam.get("caption") or cam.get("name") or "")[:140],
            "image_url": "https://www.drivebc.ca" + img.split("?")[0],
            "route": cam.get("highway_display") or cam.get("highway"),
            "direction": cam.get("orientation"),
            "latitude": coords[1],
            "longitude": coords[0],
            "region": cam.get("region_name"),
            "elevation_m": cam.get("elevation"),
            "last_modified": None,
        })
    return out


def main() -> int:
    stamp = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
    networks = []

    try:
        tfl = tfl_cameras()
    except Exception as exc:
        print("TfL failed:", exc, file=sys.stderr)
        tfl = []
    networks.append({
        "key": "tfl",
        "name": "Transport for London — jam cameras",
        "place": "London, United Kingdom",
        "country": "GB",
        "terms": "https://tfl.gov.uk/corporate/terms-and-conditions/transport-data-service",
        "note": "Published openly for public use. Stills refresh roughly every minute.",
        "count": len(tfl),
        "cameras": tfl,
    })
    print(f"TfL: {len(tfl)} cameras")

    try:
        ct = caltrans_cameras()
    except Exception as exc:
        print("Caltrans failed:", exc, file=sys.stderr)
        ct = []
    networks.append({
        "key": "caltrans",
        "name": "Caltrans — state highway cameras",
        "place": "California, United States",
        "country": "US",
        "terms": "https://dot.ca.gov/privacy-policy",
        "note": "Published by the state for traveller information. Still refreshed every few minutes.",
        "count": len(ct),
        "cameras": ct,
    })
    print(f"Caltrans: {len(ct)} cameras")

    try:
        dbc = drivebc_cameras()
    except Exception as exc:
        print("DriveBC failed:", exc, file=sys.stderr)
        dbc = []
    networks.append({
        "key": "drivebc",
        "name": "DriveBC — British Columbia highway cameras",
        "place": "British Columbia, Canada",
        "country": "CA",
        "terms": "https://www2.gov.bc.ca/gov/content/data/open-data/open-government-licence-bc",
        "note": "Published under the BC Open Government Licence. Mountain passes, "
                "coast and interior; many sit above the snow line.",
        "count": len(dbc),
        "cameras": dbc,
    })
    print(f"DriveBC: {len(dbc)} cameras")

    total = sum(n["count"] for n in networks)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({
        "generated_utc": stamp,
        "total_cameras": total,
        "networks": networks,
        "rule": "Only networks that publish stills for public use are listed, and each "
                "entry names where its terms live. A camera is not a weather station: it "
                "shows one direction, one frame, and nothing about wind, rain amount or "
                "temperature.",
    }, indent=1) + "\n")
    print(f"wrote {OUT.relative_to(ROOT)} — {total} cameras in {len(networks)} networks")
    return 0


if __name__ == "__main__":
    sys.exit(main())
