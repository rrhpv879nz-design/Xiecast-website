#!/usr/bin/env python3
"""Watch the MPC NEO Confirmation Page and report objects new to XieCast.

This is a public candidate watch, not a discovery claim. The MPC page lists
objects that observers have reported but that are not yet confirmed; XieCast
keeps the first time it saw each designation and links back to the MPC.
"""
from __future__ import annotations

import json
import re
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

URL = "https://www.minorplanetcenter.net/iau/NEO/ToConfirm.html"
PATH = Path("data/space-candidates.json")
UA = {"User-Agent": "XieCast/1.0 (public candidate watch; contact via xiecast.com)"}


def now():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def fetch():
    req = urllib.request.Request(URL, headers=UA)
    with urllib.request.urlopen(req, timeout=40) as r:
        return r.read().decode("utf-8", "replace")


def parse(html):
    rows = []
    pattern = re.compile(r'VALUE="([^"]+)">\s*(\S+)\s+(\d+)\s+(\d+)\s+\[([^\]]+)\]')
    for match in pattern.finditer(html):
        obj_id, designation, neo_prob, nights, detail = match.groups()
        date = re.search(r"(\d{4})\s+([A-Z][a-z]{2})\.?\s+(\d+(?:\.\d+)?)\s+UT", detail)
        ra = re.search(r"R\.A\.\s*=\s*([0-9]{2})\s+([0-9.]+)", detail)
        dec = re.search(r"Decl\.\s*=\s*([+-])([0-9]{2})\s+([0-9]+)", detail)
        mag = re.search(r"V\s*=\s*([0-9.]+)", detail)
        rows.append({
            "id": obj_id,
            "designation": designation,
            "neo_probability": int(neo_prob),
            "nights": int(nights),
            "observed": (date.group(0).replace("UT", "").strip() if date else None),
            "ra": (ra.group(1) + "h " + ra.group(2) + "m" if ra else None),
            "declination": (dec.group(1) + dec.group(2) + "° " + dec.group(3) + "'" if dec else None),
            "magnitude_v": float(mag.group(1)) if mag else None,
            "detail": re.sub(r"\s+", " ", detail).strip(),
            "source_url": URL,
        })
    return rows


def main():
    previous = {}
    if PATH.exists():
        old = json.loads(PATH.read_text())
        previous = {c["id"]: c for c in old.get("candidates", [])}
    rows = parse(fetch())
    stamp = now()
    current = {}
    for row in rows:
        prior = previous.get(row["id"], {})
        row["first_seen_utc"] = prior.get("first_seen_utc", stamp)
        row["last_seen_utc"] = stamp
        row["status"] = "candidate"
        current[row["id"]] = row
    new = [c for c in current.values() if c["id"] not in previous]
    cutoff = datetime.now(timezone.utc).timestamp() - 24 * 3600
    new_24h = [c for c in current.values()
               if datetime.fromisoformat(c["first_seen_utc"].replace("Z", "+00:00")).timestamp() >= cutoff]
    payload = {
        "status": "ok" if current else "empty",
        "generated_utc": stamp,
        "source": "Minor Planet Center — NEO Confirmation Page",
        "source_url": URL,
        "note": ("Public candidate watch. These objects are reported by observers and listed by the MPC; "
                 "they are not discoveries by XieCast and are not confirmed asteroids yet."),
        "count": len(current),
        "new_since_last": new,
        "new_last_24h": new_24h,
        "candidates": sorted(current.values(), key=lambda c: c["last_seen_utc"], reverse=True)[:400],
    }
    PATH.write_text(json.dumps(payload, indent=2) + "\n")
    print(f"{PATH} written: {len(current)} candidates, {len(new)} new")


if __name__ == "__main__":
    main()
