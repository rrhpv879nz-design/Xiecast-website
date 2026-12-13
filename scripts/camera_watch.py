"""Read the traffic cameras and measure what a still can actually show.

For every camera on a city board this fetches the current frame, measures it
(brightness, contrast, colour, edge detail), compares it with that camera's own
recent history, and writes the result back into the board file so the page can
print it under the picture.

The wording is deliberately careful. A still cannot say "it is raining". It can
say "this camera is darker and flatter than its own baseline", which is the
measurement, and the reader can look at the picture and judge.
"""

from __future__ import annotations

import datetime as dt
import json
import statistics
import sys
import urllib.request
from pathlib import Path

from PIL import Image, ImageFilter, ImageStat

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
HISTORY = DATA / "camera-history.json"
BOARDS = ["london.json"]
MAX_HISTORY = 60


def now_utc() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0)


def fetch(url: str) -> tuple[bytes, str | None]:
    req = urllib.request.Request(url, headers={"User-Agent": "XieCast camera watch"})
    with urllib.request.urlopen(req, timeout=25) as resp:
        return resp.read(), resp.headers.get("Last-Modified")


def measure(raw: bytes) -> dict:
    import io

    im = Image.open(io.BytesIO(raw)).convert("RGB")
    small = im.resize((176, 144))
    grey = small.convert("L")
    stat = ImageStat.Stat(grey)
    edges = ImageStat.Stat(grey.filter(ImageFilter.FIND_EDGES))
    hsv = small.convert("HSV")
    sat = ImageStat.Stat(hsv.split()[1]).mean[0]
    r, g, b = (ImageStat.Stat(ch).mean[0] for ch in small.split())
    hist = grey.histogram()
    total = sum(hist)
    dark = sum(hist[:25]) / total
    bright = sum(hist[201:]) / total
    return {
        "width": im.size[0],
        "height": im.size[1],
        "brightness": round(stat.mean[0], 1),
        "contrast": round(stat.stddev[0], 1),
        "edge_detail": round(edges.mean[0], 2),
        "colour": round(sat, 1),
        "warmth": round(r - b, 1),
        "dark_share": round(dark, 3),
        "bright_share": round(bright, 3),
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
    """Return a short band and a sentence that only claims what was measured."""
    if m["brightness"] < 35:
        return ("dark", "The frame is nearly black, so it is night there or the "
                        "camera has no usable light.")
    if m["brightness"] > 205 and m["colour"] < 40:
        return ("bright and colourless",
                "The frame is very bright and almost without colour, which is "
                "what snow on the ground looks like. It is not proof of snow.")
    if base is None:
        return ("daylight",
                "Daylight frame. No history yet for this camera, so there is "
                "nothing to compare it against.")
    edge_ratio = m["edge_detail"] / max(base["edge_detail"], 0.01)
    contrast_ratio = m["contrast"] / max(base["contrast"], 0.01)
    if edge_ratio < 0.72 or contrast_ratio < 0.7:
        return ("flatter than usual",
                "Less edge detail and contrast than this camera normally shows "
                f"(edge {m['edge_detail']:.1f} against {base['edge_detail']:.1f}). "
                "Rain on the lens, spray, fog or low cloud all look like this.")
    if edge_ratio > 1.35 and m["contrast"] > base["contrast"] * 1.2:
        return ("sharper than usual",
                "Sharper and more contrasty than this camera normally shows, "
                "which usually means dry air and good visibility.")
    return ("about normal",
            "Close to this camera's own normal, so nothing in the frame stands out.")


def main() -> int:
    history = {}
    if HISTORY.exists():
        history = json.loads(HISTORY.read_text())
    stamp = now_utc().isoformat().replace("+00:00", "Z")
    written = 0

    for board_name in BOARDS:
        path = DATA / board_name
        if not path.exists():
            continue
        board = json.loads(path.read_text())
        cams = board.get("panels", {}).get("cameras", {}).get("cameras", [])
        for cam in cams:
            try:
                raw, last_modified = fetch(cam["image_url"])
                m = measure(raw)
            except Exception as exc:  # a camera being down is normal, not fatal
                cam["observation"] = {
                    "state": "unavailable",
                    "text": "The camera did not answer just now, so there is "
                            "nothing to read from it.",
                    "checked_utc": stamp,
                    "error": type(exc).__name__,
                }
                continue

            entries = history.setdefault(cam["id"], [])
            base = baseline(entries)
            band, text = reading(m, base)
            cam["observation"] = {
                "state": "ok",
                "band": band,
                "text": text,
                "measured": m,
                "baseline": base,
                "checked_utc": stamp,
                "server_last_modified": last_modified,
                "bytes": len(raw),
            }
            entries.append({"t": stamp, **{k: m[k] for k in
                                           ("brightness", "contrast", "edge_detail", "colour")}})
            del entries[:-MAX_HISTORY]
            written += 1
            print(f"{cam['name']}: {band} (brightness {m['brightness']}, "
                  f"edge {m['edge_detail']})")

        board.setdefault("panels", {}).setdefault("cameras", {})["observed_utc"] = stamp
        path.write_text(json.dumps(board, indent=1, ensure_ascii=False) + "\n")

    HISTORY.write_text(json.dumps(history, indent=1) + "\n")
    print(f"measured {written} frames, history kept for {len(history)} cameras")
    return 0


if __name__ == "__main__":
    sys.exit(main())
