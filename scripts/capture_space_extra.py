#!/usr/bin/env python3
"""Capture comets, fireballs and orbital-debris counts for the Space page.

Three public sources, each quoted with its own timestamp and credit:
  NASA/JPL SBDB Close Approach Data API  (kind=c) for comets
  NASA/JPL Fireball Data API             for bright meteors
  CelesTrak SATCAT Boxscore              for the population of junk in orbit
"""
import json
import re
import urllib.request
from datetime import datetime, timezone

UA = {"User-Agent": "XieCast/1.0 (public data capture; contact via xiecast.com)"}


def get(url, timeout=40):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read().decode("utf-8", "replace")


def now():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def comets():
    url = ("https://ssd-api.jpl.nasa.gov/cad.api?kind=c&dist-max=1.0"
           "&date-min=now&date-max=%2B365&limit=60")
    d = json.loads(get(url))
    fields = d.get("fields", [])
    rows = []
    for r in d.get("data", []) or []:
        rec = dict(zip(fields, r))
        rows.append({
            "designation": rec.get("des"),
            "closest_utc": rec.get("cd"),
            "distance_au": round(float(rec["dist"]), 4) if rec.get("dist") else None,
            "distance_ld": round(float(rec["dist"]) * 389.17, 2) if rec.get("dist") else None,
            "speed_kms": round(float(rec["v_rel"]), 2) if rec.get("v_rel") else None,
            "absolute_magnitude": rec.get("h"),
        })
    return {
        "status": "ok" if rows else "empty",
        "generated_utc": now(),
        "source": "NASA/JPL SBDB Close Approach Data API (version 1.5), kind=c",
        "credit": ("Data: NASA/JPL Center for Near-Earth Object Studies (CNEOS), "
                   "SBDB Close Approach Data API. Credit: NASA/JPL-Caltech."),
        "window": {"days": 365, "max_distance_au": 1.0},
        "total": d.get("total"),
        "comets": rows,
    }


def fireballs():
    d = json.loads(get("https://ssd-api.jpl.nasa.gov/fireball.api?limit=25"))
    fields = d.get("fields", [])
    rows = []
    for r in d.get("data", []) or []:
        rec = dict(zip(fields, r))
        lat = rec.get("lat")
        lon = rec.get("lon")
        rows.append({
            "date_utc": rec.get("date"),
            "energy_kt": float(rec["energy"]) if rec.get("energy") else None,
            "impact_energy_kt": float(rec["impact-e"]) if rec.get("impact-e") else None,
            "latitude": (lat + rec.get("lat-dir", "")) if lat else None,
            "longitude": (lon + rec.get("lon-dir", "")) if lon else None,
            "altitude_km": float(rec["alt"]) if rec.get("alt") else None,
            "velocity_kms": float(rec["vel"]) if rec.get("vel") else None,
        })
    return {
        "status": "ok" if rows else "empty",
        "generated_utc": now(),
        "source": "NASA/JPL Fireball Data API (version 1.2)",
        "credit": ("Data: NASA/JPL Center for Near-Earth Object Studies (CNEOS), "
                   "Fireball Data API. Credit: NASA/JPL-Caltech."),
        "fireballs": rows,
    }


def debris():
    html = get("https://celestrak.org/satcat/boxscore.php")
    rows = re.findall(r"<tr[^>]*>(.*?)</tr>", html, re.S)
    all_row = None
    for r in rows:
        cells = [re.sub(r"<[^>]+>", "", c).strip()
                 for c in re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>", r, re.S)]
        if cells and cells[0] == "All" and len(cells) >= 10:
            all_row = cells
            break
    if not all_row:
        raise SystemExit("could not find the All row in the CelesTrak boxscore")

    def num(s):
        return int(s.replace(",", "")) if s.replace(",", "").isdigit() else None

    return {
        "status": "ok",
        "generated_utc": now(),
        "source": "CelesTrak SATCAT Boxscore",
        "credit": ("Data: CelesTrak (Dr T. S. Kelso), SATCAT Boxscore, "
                   "derived from the US Space Force catalogue."),
        "payloads": {"on_orbit": num(all_row[1]), "decayed": num(all_row[2]), "total": num(all_row[3])},
        "active_payloads": num(all_row[4]),
        "debris": {"on_orbit": num(all_row[5]), "decayed": num(all_row[6]), "total": num(all_row[7])},
        "all": {"on_orbit": num(all_row[8]), "decayed": num(all_row[9]), "total": num(all_row[10])},
    }


def station():
    d = json.loads(get("https://api.wheretheiss.at/v1/satellites/25544", timeout=20))
    return {
        "status": "ok",
        "generated_utc": now(),
        "source": "wheretheiss.at satellite API (25544)",
        "credit": ("Position: wheretheiss.at, from publicly published orbital "
                   "elements for the International Space Station."),
        "latitude": round(float(d["latitude"]), 4),
        "longitude": round(float(d["longitude"]), 4),
        "altitude_km": round(float(d["altitude"]), 1),
        "velocity_kmh": round(float(d["velocity"])),
        "visibility": d.get("visibility"),
        "observed_utc": datetime.fromtimestamp(int(d["timestamp"]), timezone.utc)
                                .strftime("%Y-%m-%dT%H:%M:%SZ"),
    }


def write(path, payload):
    with open(path, "w") as f:
        json.dump(payload, f, indent=2)
        f.write("\n")
    print(path, "written")


if __name__ == "__main__":
    write("data/comets.json", comets())
    write("data/fireballs.json", fireballs())
    write("data/debris.json", debris())
    write("data/iss.json", station())
