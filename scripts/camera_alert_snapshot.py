#!/usr/bin/env python3
"""Take a rotating snapshot of alert-relevant cameras.

The full camera watch rotates through all 5,587 registered cameras every few
hours. Alert review needs a smaller, faster set: the London, California and
British Columbia highway networks. This script takes a rotating sample from
each network and records what the still can and cannot show.
"""
from __future__ import annotations

import datetime as dt
import json
from pathlib import Path

from camera_watch import baseline, fetch, fire_cue, measure, reading

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
REGISTRY = DATA / "cameras.json"
HISTORY = DATA / "camera-history.json"
ALERT_HISTORY = DATA / "camera-alert-history.json"
OUT = DATA / "camera-alert-snapshots.json"
STATE = DATA / "camera-alert-state.json"
PER_NETWORK = 4


def now() -> str:
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def main() -> int:
    registry = json.loads(REGISTRY.read_text())
    history = json.loads(HISTORY.read_text()) if HISTORY.exists() else {}
    alert_history = json.loads(ALERT_HISTORY.read_text()) if ALERT_HISTORY.exists() else {}
    state = json.loads(STATE.read_text()) if STATE.exists() else {"offsets": {}}
    offsets = state.setdefault("offsets", {})
    stamp = now()
    cameras = []

    for net in registry.get("networks", []):
        flat = net.get("cameras", [])
        if not flat:
            continue
        key = net.get("name", "network")
        offset = int(offsets.get(key, 0))
        sample = [flat[(offset + i) % len(flat)] for i in range(min(PER_NETWORK, len(flat)))]
        offsets[key] = (offset + len(sample)) % len(flat)
        for cam in sample:
            try:
                raw, last_modified = fetch(cam["image_url"])
                m = measure(raw)
                entries = alert_history.setdefault(cam["id"], [])
                band, text = reading(m, baseline(entries) or baseline(history.get(cam["id"], [])))
                entries.append({"t": stamp, **{k: m[k] for k in
                                               ("brightness", "contrast", "edge_detail", "colour")}})
                del entries[:-200]
                cameras.append({
                    "id": cam["id"], "name": cam["name"], "network": net["name"],
                    "place": net.get("place"), "image_url": cam["image_url"],
                    "state": "ok", "band": band, "text": text, "cue": fire_cue(m), "measured": m,
                    "checked_utc": stamp, "server_last_modified": last_modified,
                    "bytes": len(raw),
                })
            except Exception as exc:
                cameras.append({
                    "id": cam["id"], "name": cam["name"], "network": net["name"],
                    "place": net.get("place"), "image_url": cam["image_url"],
                    "state": "unavailable", "checked_utc": stamp,
                    "text": "The camera did not answer just now.",
                    "error": type(exc).__name__,
                })

    STATE.write_text(json.dumps(state, separators=(",", ":")) + "\n")
    ALERT_HISTORY.write_text(json.dumps(alert_history, separators=(",", ":")) + "\n")
    bands = {}
    for cam in cameras:
        if cam.get("band"):
            bands[cam["band"]] = bands.get(cam["band"], 0) + 1
    labels = {
        "flatter than usual": "Camera: flat \u2014 possible rain, spray or fog",
        "sharper than usual": "Camera: sharp \u2014 dry air likely",
        "bright and colourless": "Camera: bright and colourless \u2014 possible snow",
        "about normal": "Camera: normal",
        "night": "Camera: night",
        "daylight, no history yet": "Camera: daylight, no history yet",
    }
    networks = []
    for net in registry.get("networks", []):
        rows = [c for c in cameras if c["network"] == net.get("name")]
        if not rows:
            continue
        counts = {}
        for row in rows:
            if row.get("band"):
                counts[row["band"]] = counts.get(row["band"], 0) + 1
        dominant = max(counts, key=counts.get) if counts else ""
        networks.append({
            "name": net.get("name"), "place": net.get("place"),
            "sampled": len(rows),
            "answered": sum(1 for row in rows if row["state"] == "ok"),
            "bands": counts, "dominant_band": dominant,
            "label": labels.get(dominant, "Camera: no comparison yet"),
            "checked_utc": stamp,
        })
    payload = {
        "status": "ok" if any(c["state"] == "ok" for c in cameras) else "unavailable",
        "generated_utc": stamp,
        "registry_total": registry.get("total_cameras"),
        "sampled": len(cameras),
        "per_network": PER_NETWORK,
        "bands": bands,
        "networks": networks,
        "cameras": cameras,
        "limits": ("A still shows one direction at one moment. It cannot measure rainfall, wind, "
                   "temperature or road state. The band compares this frame with the camera's own "
                   "recent history where available. A warm-patch or grey-haze cue can be a fire, smoke, "
                   "sunset, fog or artificial light; it is not a fire confirmation. This is evidence for a human "
                   "alert review, not an alert and not a rainfall measurement."),
    }
    OUT.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"{OUT} written: {len(cameras)} cameras, {sum(1 for c in cameras if c['state'] == 'ok')} answered")
    return 0 if payload["status"] == "ok" else 1


if __name__ == "__main__":
    raise SystemExit(main())
