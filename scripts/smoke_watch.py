#!/usr/bin/env python3
"""Screen a fixed camera sample for a sustained smoke-like change.

This is a screening aid, not a fire detector. It compares each frame with the
camera's own daylight history and only raises "possible smoke" when two
consecutive frames are both flatter and less colourful than normal. A smoke
screening result still needs a human check and an official agency report.
"""
from __future__ import annotations

import datetime as dt
import json
import math
from pathlib import Path

from camera_watch import baseline, fetch, fire_cue, measure

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
REGISTRY = DATA / "cameras.json"
HAZARD = DATA / "hazard-live.json"
HISTORY = DATA / "smoke-watch-history.json"
OUT = DATA / "smoke-watch.json"
PER_NETWORK = 4
MAX_HISTORY = 200


def now() -> str:
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def distance_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return round(2 * r * math.asin(math.sqrt(a)), 1)


def wildfire_events() -> list[dict]:
    if not HAZARD.exists():
        return []
    try:
        payload = json.loads(HAZARD.read_text())
    except Exception:
        return []
    rows = []
    for event in payload.get("nasa_events", []):
        if event.get("category") != "Wildfires":
            continue
        if event.get("latitude") is None or event.get("longitude") is None:
            continue
        rows.append(event)
    return rows


def satellite_context(cam: dict, events: list[dict]) -> dict | None:
    lat, lon = cam.get("latitude"), cam.get("longitude")
    if lat is None or lon is None:
        return None
    best = None
    for event in events:
        km = distance_km(float(lat), float(lon), float(event["latitude"]), float(event["longitude"]))
        if km <= 750 and (best is None or km < best["distance_km"]):
            best = {
                "title": event.get("title"),
                "distance_km": km,
                "date_utc": event.get("date_utc"),
                "url": event.get("url"),
            }
    return best


def is_flat(entry: dict, base: dict) -> bool:
    if entry.get("brightness", 0) < 45:
        return False
    edge_ratio = entry.get("edge_detail", 0) / max(base["edge_detail"], 0.01)
    contrast_ratio = entry.get("contrast", 0) / max(base["contrast"], 0.01)
    return edge_ratio < 0.72 or contrast_ratio < 0.7


def screen(m: dict, entries: list[dict]) -> tuple[str, str]:
    if m["brightness"] < 35:
        return ("night", "Nearly black: it is night there, or the camera has no usable light.")
    if m["brightness"] > 205 and m["colour"] < 40:
        return ("snow?", "Very bright and almost colourless, which is what snow looks like. Not smoke evidence.")
    base = baseline(entries)
    if base is None:
        return ("no history", "Daylight frame. No daylight history yet, so there is nothing to compare it against.")
    edge_ratio = m["edge_detail"] / max(base["edge_detail"], 0.01)
    contrast_ratio = m["contrast"] / max(base["contrast"], 0.01)
    flat = edge_ratio < 0.72 or contrast_ratio < 0.7
    previous_flat = sum(1 for entry in entries[-2:] if is_flat(entry, base))
    monochrome = base["colour"] < 10 or m["colour"] < 5
    if monochrome:
        # A monochrome camera has no colour to lose, so demand a clear edge drop.
        strong_flat = edge_ratio < 0.55 and contrast_ratio < 0.65
        if strong_flat and previous_flat >= 1:
            return ("possible smoke",
                    "Two consecutive frames are much flatter than this monochrome camera's normal. "
                    "Possible smoke, fog, spray or haze. Not a fire confirmation.")
    else:
        desaturated = m["colour"] <= max(base["colour"] * 0.75, 35)
        if flat and desaturated and previous_flat >= 1:
            return ("possible smoke",
                    "Two consecutive frames are flatter and less colourful than this camera's normal. "
                    "Possible smoke, fog, spray or haze. Not a fire confirmation.")
    if flat:
        return ("flatter than usual",
                "Flatter than this camera's normal. Rain, spray, fog, smoke or low cloud can all look like this.")
    return ("about normal", "Close to this camera's own normal, so nothing in the frame stands out.")


def main() -> int:
    registry = json.loads(REGISTRY.read_text())
    history = json.loads(HISTORY.read_text()) if HISTORY.exists() else {}
    events = wildfire_events()
    stamp = now()
    cameras = []

    for net in registry.get("networks", []):
        for cam in net.get("cameras", [])[:PER_NETWORK]:
            try:
                raw, last_modified = fetch(cam["image_url"])
                m = measure(raw)
                entries = history.setdefault(cam["id"], [])
                state, text = screen(m, entries)
                entries.append({"t": stamp, **{k: m[k] for k in
                                               ("brightness", "contrast", "edge_detail", "colour")}})
                del entries[:-MAX_HISTORY]
                cameras.append({
                    "id": cam["id"], "name": cam["name"], "network": net.get("name"),
                    "place": net.get("place"), "image_url": cam["image_url"],
                    "state": state, "text": text, "cue": fire_cue(m),
                    "satellite": satellite_context(cam, events),
                    "measured": m, "checked_utc": stamp,
                    "server_last_modified": last_modified, "bytes": len(raw),
                })
            except Exception as exc:
                cameras.append({
                    "id": cam["id"], "name": cam["name"], "network": net.get("name"),
                    "place": net.get("place"), "image_url": cam["image_url"],
                    "state": "unavailable", "cue": "", "satellite": satellite_context(cam, events),
                    "checked_utc": stamp, "text": "The camera did not answer just now.",
                    "error": type(exc).__name__,
                })

    HISTORY.write_text(json.dumps(history, separators=(",", ":")) + "\n")
    states: dict[str, int] = {}
    for cam in cameras:
        states[cam["state"]] = states.get(cam["state"], 0) + 1
    payload = {
        "status": "ok" if any(c["state"] not in ("unavailable",) for c in cameras) else "unavailable",
        "generated_utc": stamp,
        "sampled": len(cameras),
        "answered": sum(1 for c in cameras if c["state"] != "unavailable"),
        "states": states,
        "cameras": cameras,
        "limits": ("Two consecutive frames must be flatter and less colourful than the camera's own daylight "
                   "history before a row says possible smoke. That is a screening cue, not a fire confirmation. "
                   "A NASA EONET wildfire within 750 km is context, not confirmation. No alert is sent."),
    }
    OUT.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"{OUT} written: {len(cameras)} cameras, {payload['answered']} answered")
    return 0 if payload["status"] == "ok" else 1


if __name__ == "__main__":
    raise SystemExit(main())
