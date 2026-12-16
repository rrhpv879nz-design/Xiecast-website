#!/usr/bin/env python3
"""Build the satellite fire-hotspot layer from NASA FIRMS MODIS 24 h data.

FIRMS publishes this global CSV without an API key. It is a 1 km thermal
anomaly product, not a fire perimeter. High-confidence detections only.
"""
from __future__ import annotations

import csv
import io
import json
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

SOURCE_URL = "https://firms.modaps.eosdis.nasa.gov/data/active_fire/modis-c6.1/csv/MODIS_C6_1_Global_24h.csv"
SOURCE_NAME = "NASA FIRMS MODIS C6.1 Global 24h"
MIN_CONFIDENCE = 70


def fetch_csv() -> str:
    request = urllib.request.Request(SOURCE_URL, headers={"User-Agent": "XieEmergency/1.0 (hello@xiecast.com)"})
    with urllib.request.urlopen(request, timeout=90) as response:
        if response.status != 200:
            raise RuntimeError(f"FIRMS returned HTTP {response.status}")
        return response.read().decode("utf-8", "replace")


def parse_rows(text: str) -> list[dict]:
    rows = []
    for row in csv.DictReader(io.StringIO(text)):
        try:
            lat = float(row["latitude"])
            lon = float(row["longitude"])
            confidence = int(float(row.get("confidence") or 0))
            frp = float(row.get("frp") or 0)
            date = row["acq_date"]
            time = (row.get("acq_time") or "0000").zfill(4)
            acquired = datetime.strptime(date + time, "%Y-%m-%d%H%M").replace(tzinfo=timezone.utc)
        except (KeyError, TypeError, ValueError):
            continue
        if confidence < MIN_CONFIDENCE or frp <= 0:
            continue
        satellite = {"A": "Aqua", "T": "Terra"}.get(row.get("satellite", ""), row.get("satellite") or "MODIS")
        rows.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [round(lon, 5), round(lat, 5)]},
            "properties": {
                "id": f"{date}T{time}Z:{lat:.3f}:{lon:.3f}",
                "frp": round(frp, 1),
                "confidence": confidence,
                "acq_utc": acquired.strftime("%Y-%m-%dT%H:%M:%SZ"),
                "satellite": satellite,
                "daynight": row.get("daynight") or "",
                "source": "NASA FIRMS",
            },
        })
    rows.sort(key=lambda item: (item["properties"]["acq_utc"], item["properties"]["frp"]), reverse=True)
    return rows


def main() -> None:
    root = Path(sys.argv[1] if len(sys.argv) > 1 else ".").resolve()
    out_dir = root / "data" / "globe"
    out_dir.mkdir(parents=True, exist_ok=True)
    rows = parse_rows(fetch_csv())
    if not rows:
        raise SystemExit("FIRMS returned no high-confidence rows; keeping the previous snapshot")
    generated = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    latest = max(item["properties"]["acq_utc"] for item in rows)
    limits = ("MODIS 1 km thermal anomaly. A hotspot can be a wildfire, crop burning, "
              "industrial heat or another heat source. It is not a fire perimeter. "
              "High-confidence detections only (confidence 70+).")
    payload = {
        "generated_utc": generated,
        "data_timestamp": latest,
        "source": SOURCE_NAME,
        "source_url": "https://firms.modaps.eosdis.nasa.gov/",
        "count": len(rows),
        "filter": f"confidence >= {MIN_CONFIDENCE}, FRP > 0",
        "cadence": "FIRMS global 24 h CSV is refreshed roughly every 3 hours; the site rebuilds it every 10 minutes.",
        "limits": limits,
        "features": rows,
    }
    meta = {key: payload[key] for key in ("generated_utc", "data_timestamp", "source", "source_url", "count", "filter", "cadence", "limits")}
    meta["file"] = "data/globe/fire-hotspots.json"
    (out_dir / "fire-hotspots.json").write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n")
    (out_dir / "fire-hotspots-meta.json").write_text(json.dumps(meta, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"wrote {out_dir / 'fire-hotspots.json'}: {len(rows)} hotspots; latest {latest}")


if __name__ == "__main__":
    main()
