#!/usr/bin/env python3
"""Model gate and loader for smoke watch.

A score is published only when data/smoke-model.json says "validated", the
weights file exists and the validation has a measured false-positive rate. A
score is a screening cue, never a fire confirmation.
"""
from __future__ import annotations

import datetime as dt
import io
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CARD = ROOT / "data" / "smoke-model.json"
WEIGHTS = ROOT / "data" / "smoke-model.pt"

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

_RUNTIME = None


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


def _runtime():
    global _RUNTIME
    if _RUNTIME is not None:
        return _RUNTIME
    import torch
    from torchvision import models, transforms

    checkpoint = torch.load(WEIGHTS, map_location="cpu", weights_only=False)
    model = models.mobilenet_v3_small(weights=None)
    model.classifier[3] = torch.nn.Linear(model.classifier[3].in_features, 3)
    model.load_state_dict(checkpoint["state_dict"])
    model.eval()
    tf = transforms.Compose([
        transforms.Resize((checkpoint["input_size"], checkpoint["input_size"])),
        transforms.ToTensor(),
        transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
    ])
    _RUNTIME = (torch, model, tf, checkpoint)
    return _RUNTIME


def predict(raw: bytes) -> float:
    """Return the raw smoke probability, bypassing the publication gate."""
    from PIL import Image

    torch, net, tf, _checkpoint = _runtime()
    image = Image.open(io.BytesIO(raw)).convert("RGB")
    with torch.no_grad():
        probs = torch.softmax(net(tf(image).unsqueeze(0)), dim=1)[0]
    return float(probs[2])


def score(raw: bytes) -> dict:
    """Return a smoke probability only when a validated model is installed."""
    model = card()
    camera = model.get("camera_validation") or {}
    if (model.get("status") != "validated" or not model.get("trained")
            or not WEIGHTS.exists()
            or camera.get("labelled_frames", 0) < 100
            or camera.get("false_positive_rate") is None):
        return {"status": "not scored", "score": None, "reason": model.get("decision", DEFAULT["decision"])}
    try:
        from PIL import Image

        smoke = predict(raw)
        threshold = float(_runtime()[3].get("threshold", 0.5))
        return {
            "status": "scored",
            "score": round(smoke, 3),
            "label": "smoke" if smoke >= threshold else "clear",
            "threshold": threshold,
            "model": f"{model.get('name')} {model.get('version')}",
            "note": "Screening cue only. Not a fire confirmation.",
        }
    except Exception as exc:
        return {"status": "not scored", "score": None, "reason": f"model runtime unavailable: {type(exc).__name__}"}


if __name__ == "__main__":
    print(json.dumps(card(), indent=2))
