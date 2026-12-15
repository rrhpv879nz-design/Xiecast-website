#!/usr/bin/env python3
"""Measure the smoke candidate on reviewed camera frames.

Labels are in data/smoke-camera-labels.json. The gate opens only when there
are at least 100 clear frames and 20 smoke frames, the camera false-positive
rate is at most 5% and camera smoke recall is at least 70%.
"""
from __future__ import annotations

import datetime as dt
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import camera_watch
import smoke_model

LABELS = ROOT / "data" / "smoke-camera-labels.json"
REGISTRY = ROOT / "data" / "cameras.json"
CARD = ROOT / "data" / "smoke-model.json"


def now() -> str:
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def main() -> int:
    labels = json.loads(LABELS.read_text())
    registry = json.loads(REGISTRY.read_text())
    urls = {}
    for network in registry.get("networks", []):
        for cam in network.get("cameras", []):
            urls[cam["id"]] = cam["image_url"]
    threshold = float(smoke_model._runtime()[3].get("threshold", 0.5))
    clear_total = clear_fp = smoke_total = smoke_tp = unavailable = 0
    for row in labels.get("labels", []):
        cid = row.get("camera_id")
        label = row.get("label")
        if label == "unavailable":
            unavailable += 1
            continue
        if cid not in urls or label not in ("clear", "smoke"):
            continue
        try:
            raw, _ = camera_watch.fetch(urls[cid])
            probability = smoke_model.predict(raw)
        except Exception:
            unavailable += 1
            continue
        if label == "clear":
            clear_total += 1
            clear_fp += probability >= threshold
        else:
            smoke_total += 1
            smoke_tp += probability >= threshold
    fpr = round(clear_fp / clear_total, 3) if clear_total else None
    recall = round(smoke_tp / smoke_total, 3) if smoke_total else None
    validated = (clear_total >= 100 and smoke_total >= 20 and fpr is not None
                 and fpr <= 0.05 and recall is not None and recall >= 0.70)
    card = json.loads(CARD.read_text())
    card["status"] = "validated" if validated else "not validated"
    card["camera_validation"] = {
        "labelled_frames": clear_total + smoke_total,
        "clear_frames": clear_total,
        "smoke_frames": smoke_total,
        "threshold": threshold,
        "false_positive_rate": fpr,
        "recall": recall,
        "unavailable": unavailable,
        "reviewed_utc": labels.get("reviewed_utc"),
        "method": labels.get("method"),
        "note": ("Camera gate passed." if validated else
                 "Camera gate not passed. No score is published."),
    }
    card["decision"] = (
        f"Camera test: {clear_total} clear frames, {smoke_total} smoke frames, "
        f"false-positive rate {fpr if fpr is not None else 'not measured'}, "
        f"recall {recall if recall is not None else 'not measured'}. "
        + ("The camera gate passed." if validated else
           "The camera gate did not pass, so no score is published.")
    )
    card["updated_utc"] = now()
    CARD.write_text(json.dumps(card, indent=2) + "\n")
    print(json.dumps(card["camera_validation"], indent=2))
    return 0 if validated else 2


if __name__ == "__main__":
    raise SystemExit(main())
