#!/usr/bin/env python3
"""One-minute smoke screening worker.

Run this on a persistent host, not in GitHub Actions: Actions cannot schedule
faster than five minutes. The worker writes data/smoke-live.json for the
hazards-smoke-live.html page. It never sends an alert and never confirms a fire.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import platform
import time
from pathlib import Path

import smoke_model
from camera_watch import fetch, fire_cue, measure
from smoke_watch import MAX_HISTORY, REGISTRY, screen, satellite_context, wildfire_events

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
HISTORY = DATA / "smoke-watch-history.json"
OUT = DATA / "smoke-live.json"
OFFICIAL = DATA / "official-fire-confirmations.json"
SCHEDULE = DATA / "ai-schedule.json"
PER_NETWORK = 4


def now() -> str:
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def job() -> dict:
    try:
        jobs = json.loads(SCHEDULE.read_text()).get("jobs", [])
    except Exception:
        return {}
    return next((row for row in jobs if row.get("id") == "job-smoke-live"), {})


def confirmations() -> dict[str, dict]:
    if not OFFICIAL.exists():
        return {}
    try:
        rows = json.loads(OFFICIAL.read_text()).get("confirmations", [])
    except Exception:
        return {}
    out = {}
    for row in rows:
        if row.get("confirmed") and row.get("agency") and row.get("url") and row.get("camera_id"):
            out[row["camera_id"]] = row
    return out


def run_once(history: dict, events: list[dict], confirmed: dict[str, dict], started: str, cycles: int) -> dict:
    stamp = now()
    cameras = []
    for net in json.loads(REGISTRY.read_text()).get("networks", []):
        for cam in net.get("cameras", [])[:PER_NETWORK]:
            official = confirmed.get(cam["id"])
            row = {
                "id": cam["id"], "name": cam["name"], "network": net.get("name"),
                "place": net.get("place"), "image_url": cam["image_url"],
                "checked_utc": stamp, "satellite": satellite_context(cam, events),
                "official": {"confirmed": bool(official), "agency": (official or {}).get("agency"),
                              "url": (official or {}).get("url")},
            }
            try:
                raw, last_modified = fetch(cam["image_url"])
                m = measure(raw)
                entries = history.setdefault(cam["id"], [])
                state, text = screen(m, entries)
                entries.append({"t": stamp, **{k: m[k] for k in
                                               ("brightness", "contrast", "edge_detail", "colour")}})
                del entries[:-MAX_HISTORY]
                row.update({
                    "state": state, "text": text, "cue": fire_cue(m), "measured": m,
                    "model": smoke_model.score(raw), "server_last_modified": last_modified,
                    "bytes": len(raw),
                })
            except Exception as exc:
                row.update({
                    "state": "unavailable", "text": "The camera did not answer just now.",
                    "cue": "", "model": {"status": "not scored", "score": None,
                                          "reason": "camera unavailable"},
                    "error": type(exc).__name__,
                })
            cameras.append(row)
    states: dict[str, int] = {}
    for cam in cameras:
        states[cam["state"]] = states.get(cam["state"], 0) + 1
    return {
        "status": "ok" if any(c["state"] != "unavailable" for c in cameras) else "unavailable",
        "generated_utc": stamp,
        "worker": {
            "id": "smoke-live-1", "host": platform.node(), "started_utc": started,
            "heartbeat_utc": stamp, "interval_seconds": 60, "cycles": cycles,
        },
        "job": job(),
        "model": smoke_model.card(),
        "official_rule": json.loads(OFFICIAL.read_text()).get("rule", "") if OFFICIAL.exists() else "",
        "sampled": len(cameras),
        "answered": sum(1 for c in cameras if c["state"] != "unavailable"),
        "states": states,
        "cameras": cameras,
        "limits": ("Live worker screening only. Two consecutive flat, low-colour frames are a cue for human "
                   "review, not a fire confirmation. Model scores are withheld until the model is validated. "
                   "No fire is confirmed without an official agency report. No alert is sent."),
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--once", action="store_true")
    parser.add_argument("--interval", type=int, default=60)
    args = parser.parse_args()
    history = json.loads(HISTORY.read_text()) if HISTORY.exists() else {}
    events = wildfire_events()
    confirmed = confirmations()
    started = now()
    cycles = 0
    while True:
        cycles += 1
        try:
            payload = run_once(history, events, confirmed, started, cycles)
            tmp = OUT.with_suffix(".tmp")
            tmp.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n")
            tmp.replace(OUT)
            HISTORY.write_text(json.dumps(history, separators=(",", ":")) + "\n")
            print(f"{payload['generated_utc']} cycle {cycles}: {payload['answered']}/{payload['sampled']} cameras", flush=True)
        except Exception as exc:
            print(f"cycle {cycles} failed: {type(exc).__name__}: {exc}", flush=True)
            if args.once:
                return 1
        if args.once:
            return 0
        time.sleep(max(15, args.interval))


if __name__ == "__main__":
    raise SystemExit(main())
