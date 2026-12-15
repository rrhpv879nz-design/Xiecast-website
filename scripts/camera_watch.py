"""Read the registered cameras and measure what a still can actually show.

Every run takes a rotating sample of the registry (default 60 frames), fetches
the current picture, measures it - brightness, contrast, colour, edge detail -
and compares it with that camera's own recent history. The result is written to
data/camera-observations.json for the page, and, where the camera also appears
on a city board, into that board as well.

The wording stays careful on purpose. A still cannot say "it is raining". It can
say "this camera is flatter than its own normal", which is the measurement, and
leave the judgement to a reader or to a model trained on labelled frames.
"""

from __future__ import annotations

import datetime as dt
import io
import json
import statistics
import sys
import urllib.request
from pathlib import Path

from PIL import Image, ImageFilter, ImageStat

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
REGISTRY = DATA / "cameras.json"
HISTORY = DATA / "camera-history.json"
OBSERVATIONS = DATA / "camera-observations.json"
BOARD = DATA / "london.json"
SAMPLE = int(sys.argv[1]) if len(sys.argv) > 1 and sys.argv[1].isdigit() else 60
MAX_HISTORY = 200


def stamp_now() -> str:
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def fetch(url: str) -> tuple[bytes, str | None]:
    req = urllib.request.Request(url, headers={"User-Agent": "XieCast camera watch"})
    with urllib.request.urlopen(req, timeout=20) as resp:
        return resp.read(), resp.headers.get("Last-Modified")


def measure(raw: bytes) -> dict:
    im = Image.open(io.BytesIO(raw)).convert("RGB")
    small = im.resize((176, 144))
    grey = small.convert("L")
    stat = ImageStat.Stat(grey)
    edges = ImageStat.Stat(grey.filter(ImageFilter.FIND_EDGES))
    sat = ImageStat.Stat(small.convert("HSV").split()[1]).mean[0]
    r, g, b = (ImageStat.Stat(ch).mean[0] for ch in small.split())
    hist = grey.histogram()
    total = sum(hist) or 1
    pixels = list(small.getdata())
    orange = sum(1 for r, g, b in pixels if r > 140 and r > g * 1.25 and g >= b * 0.9)
    warm_bright = sum(1 for r, g, b in pixels if r > 175 and g > 95 and b < 120 and r - b > 45)
    return {
        "width": im.size[0],
        "height": im.size[1],
        "brightness": round(stat.mean[0], 1),
        "contrast": round(stat.stddev[0], 1),
        "edge_detail": round(edges.mean[0], 2),
        "colour": round(sat, 1),
        "warmth": round(r - b, 1),
        "dark_share": round(sum(hist[:25]) / total, 3),
        "bright_share": round(sum(hist[201:]) / total, 3),
        "orange_share": round(orange / total, 3),
        "warm_bright_share": round(warm_bright / total, 3),
    }


def baseline(entries: list[dict]) -> dict | None:
    day = [e for e in entries if e["brightness"] >= 45]
    if len(day) < 3:
        return None
    return {
        "brightness": statistics.median(e["brightness"] for e in day),
        "contrast": statistics.median(e["contrast"] for e in day),
        "edge_detail": statistics.median(e["edge_detail"] for e in day),
        "colour": statistics.median(e["colour"] for e in day),
        "samples": len(day),
    }


def reading(m: dict, base: dict | None) -> tuple[str, str]:
    if m["brightness"] < 35:
        return ("night", "Nearly black: it is night there, or the camera has no usable light.")
    if m["brightness"] > 205 and m["colour"] < 40:
        return ("bright and colourless",
                "Very bright and almost without colour, which is what snow on the "
                "ground looks like. Not proof of snow.")
    if base is None:
        return ("daylight, no history yet",
                "Daylight frame. No history for this camera yet, so there is nothing "
                "to compare it against.")
    edge_ratio = m["edge_detail"] / max(base["edge_detail"], 0.01)
    contrast_ratio = m["contrast"] / max(base["contrast"], 0.01)
    if edge_ratio < 0.72 or contrast_ratio < 0.7:
        return ("flatter than usual",
                f"Less edge detail and contrast than this camera normally shows "
                f"(edge {m['edge_detail']:.1f} against {base['edge_detail']:.1f}). "
                "Rain on the lens, spray, fog, smoke or low cloud all look like this.")
    if edge_ratio > 1.35 and m["contrast"] > base["contrast"] * 1.2:
        return ("sharper than usual",
                "Sharper and more contrasty than this camera normally shows, which "
                "usually means dry air and good visibility.")
    return ("about normal",
            "Close to this camera's own normal, so nothing in the frame stands out.")


def fire_cue(m: dict) -> str:
    """Absolute colour cue only; a warm patch is not a fire confirmation."""
    if m.get("orange_share", 0) >= 0.04:
        return "Warm orange patch: possible fire, sunset or artificial light. Not proof."
    if m.get("warm_bright_share", 0) >= 0.03:
        return "Bright warm patch: possible fire or artificial light. Not proof."
    if m.get("brightness", 0) > 45 and m.get("contrast", 99) < 22 and m.get("colour", 99) < 28:
        return "Grey, low-contrast frame: possible smoke, fog or haze. Not proof."
    return ""


def main() -> int:
    registry = json.loads(REGISTRY.read_text())
    history = json.loads(HISTORY.read_text()) if HISTORY.exists() else {}
    state = history.pop("__state__", {"offset": 0})
    offset = state.get("offset", 0)

    flat = []
    for net in registry["networks"]:
        for cam in net["cameras"]:
            flat.append((net, cam))
    if not flat:
        print("registry is empty", file=sys.stderr)
        return 1

    total = len(flat)
    sample = [flat[(offset + i) % total] for i in range(min(SAMPLE, total))]
    state["offset"] = (offset + len(sample)) % total

    stamp = stamp_now()
    results, bands = [], {}
    for net, cam in sample:
        try:
            raw, last_modified = fetch(cam["image_url"])
            m = measure(raw)
        except Exception as exc:
            results.append({
                "id": cam["id"], "name": cam["name"], "network": net["name"],
                "place": net["place"], "image_url": cam["image_url"],
                "state": "unavailable", "checked_utc": stamp,
                "text": "The camera did not answer just now.",
                "error": type(exc).__name__,
            })
            continue

        entries = history.setdefault(cam["id"], [])
        base = baseline(entries)
        band, text = reading(m, base)
        bands[band] = bands.get(band, 0) + 1
        results.append({
            "id": cam["id"], "name": cam["name"], "network": net["name"],
            "place": net["place"], "image_url": cam["image_url"],
            "state": "ok", "band": band, "text": text, "measured": m,
            "baseline": base, "checked_utc": stamp,
            "server_last_modified": last_modified, "bytes": len(raw),
        })
        entries.append({"t": stamp, **{k: m[k] for k in
                                       ("brightness", "contrast", "edge_detail", "colour")}})
        del entries[:-MAX_HISTORY]

    history["__state__"] = state
    HISTORY.write_text(json.dumps(history, indent=1) + "\n")

    OBSERVATIONS.write_text(json.dumps({
        "generated_utc": stamp,
        "registry_total": total,
        "sampled": len(results),
        "sample_offset": offset,
        "bands": bands,
        "cameras": results,
        "limits": "A still shows one direction at one moment. These measurements "
                  "describe brightness, colour and edge detail, not rainfall, wind, "
                  "temperature or road state.",
    }, indent=1) + "\n")

    # keep the London board's camera cards in step with the same reading
    if BOARD.exists():
        board = json.loads(BOARD.read_text())
        by_id = {r["id"]: r for r in results}
        for cam in board.get("panels", {}).get("cameras", {}).get("cameras", []):
            hit = by_id.get(cam["id"])
            if hit and hit["state"] == "ok":
                cam["observation"] = {
                    "state": "ok", "band": hit["band"], "text": hit["text"],
                    "measured": hit["measured"], "baseline": hit["baseline"],
                    "checked_utc": hit["checked_utc"],
                }
        board.setdefault("panels", {}).setdefault("cameras", {})["observed_utc"] = stamp
        BOARD.write_text(json.dumps(board, indent=1, ensure_ascii=False) + "\n")

    print(f"sampled {len(results)} of {total} cameras at offset {offset}")
    for band, n in sorted(bands.items(), key=lambda kv: -kv[1]):
        print(f"  {n:3d}  {band}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
