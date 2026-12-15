#!/usr/bin/env python3
"""Model gate for smoke watch.

The gate deliberately refuses to score frames until a model has been trained on
labelled frames and its false-positive rate has been measured. A score is never
a fire confirmation, and no alert is sent from a score.
"""
from __future__ import annotations

import datetime as dt
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CARD = ROOT / "data" / "smoke-model.json"
WEIGHTS = ROOT / "data" / "smoke-model-weights.json"

DEFAULT = {
    "name": "smoke-candidate",
    "version": "0.0.0",
    "status": "not validated",
    "trained": False,
    "training_frames": 0,
    "validation": {
        "labelled_frames": 0,
        "false_positive_rate": None,
        "recall": None,
        "precision": None,
    },
    "decision": ("No score is published. A model must be trained on labelled frames and its "
                 "false-positive rate measured before it can score a camera frame."),
}


def now() -> str:
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def card() -> dict:
    if CARD.exists():
        try:
            data = json.loads(CARD.read_text())
            return {**DEFAULT, **data}
        except Exception:
            pass
    return dict(DEFAULT)


def score(_raw: bytes) -> dict:
    """Return a score only when a validated model is installed."""
    model = card()
    if model.get("status") != "validated" or not model.get("trained") or not WEIGHTS.exists():
        return {"status": "not scored", "score": None, "reason": model.get("decision", DEFAULT["decision"])}
    return {"status": "not scored", "score": None, "reason": "the validated model loader is not installed"}


if __name__ == "__main__":
    print(json.dumps(card(), indent=2))
