"""XieCast watch — the always-on half of the hazards board.

One small program, meant for a £4-a-month server, that does three things:

  * asks the official feeds every fifteen seconds and records what changed;
  * reads a curated set of public cameras every thirty seconds, measuring each
    frame against that camera's own history;
  * serves the result as one JSON document, so a page anywhere can show it, and
    optionally pushes a message the moment a warning level changes.

It does not predict anything and it does not issue warnings of its own. Every
alert it carries is the agency's, with the agency named.
"""

from __future__ import annotations

import asyncio
import io
import json
import os
import statistics
from datetime import datetime, timezone
from pathlib import Path

import httpx
from PIL import Image, ImageFilter, ImageStat

ROOT = Path(__file__).resolve().parent
STATE = ROOT / "state"
STATE.mkdir(exist_ok=True)
HISTORY_FILE = STATE / "camera-history.json"
SNAPSHOT_FILE = STATE / "snapshot.json"
EVENTS_FILE = STATE / "events.jsonl"

FEED_INTERVAL = float(os.environ.get("FEED_INTERVAL", "15"))
CAMERA_INTERVAL = float(os.environ.get("CAMERA_INTERVAL", "30"))
CAMERA_BATCH = int(os.environ.get("CAMERA_BATCH", "40"))
CAMERA_MAX = int(os.environ.get("CAMERA_MAX", "240"))
PORT = int(os.environ.get("PORT", "8080"))
WEBHOOK = os.environ.get("ALERT_WEBHOOK", "").strip()
UA = "XieCast-watch/1.0 (+https://rrhpv879nz-design.github.io/Xiecast-website/)"

FEEDS = {
    "floods": "https://environment.data.gov.uk/flood-monitoring/id/floods",
    "quakes": "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_hour.geojson",
    "events": "https://eonet.gsfc.nasa.gov/api/v3/events?status=open&days=7",
}

snapshot: dict = {
    "generated_utc": None,
    "feeds": {},
    "cameras": {"sampled": 0, "readings": []},
    "changes": [],
}
history: dict = {}
events_seen: set[str] = set()


def utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def load_history() -> None:
    global history
    if HISTORY_FILE.exists():
        history = json.loads(HISTORY_FILE.read_text())


def save_history() -> None:
    HISTORY_FILE.write_text(json.dumps(history))


def note_change(kind: str, key: str, text: str, level: int | None = None) -> None:
    entry = {"t": utc_now(), "kind": kind, "key": key, "text": text}
    if level is not None:
        entry["level"] = level
    snapshot["changes"].append(entry)
    del snapshot["changes"][:-50]
    with EVENTS_FILE.open("a") as fh:
        fh.write(json.dumps(entry) + "\n")
    print("CHANGE", entry, flush=True)
    if WEBHOOK and (level is None or level <= 2):
        asyncio.create_task(push_alert(text))


async def push_alert(text: str) -> None:
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            await client.post(WEBHOOK, json={"text": "XieCast: " + text})
    except Exception as exc:  # a webhook failing must never stop the watch
        print("webhook failed:", type(exc).__name__, flush=True)


def summarise_floods(items: list[dict]) -> dict:
    counts = {1: 0, 2: 0, 3: 0}
    for item in items:
        lvl = item.get("severityLevel")
        if lvl in counts:
            counts[lvl] += 1
    return {
        "in_force": len([i for i in items if i.get("severityLevel") in (1, 2, 3)]),
        "severe": counts[1],
        "warnings": counts[2],
        "alerts": counts[3],
        "areas": [
            {
                "level": i.get("severityLevel"),
                "area": i.get("description"),
                "river": (i.get("floodArea") or {}).get("riverOrSea"),
                "county": (i.get("floodArea") or {}).get("county"),
                "raised": i.get("timeRaised"),
                "message": (i.get("message") or "")[:400],
            }
            for i in sorted(items, key=lambda x: x.get("severityLevel") or 9)
            if i.get("severityLevel") in (1, 2, 3)
        ],
    }


async def poll_floods(client: httpx.AsyncClient) -> None:
    r = await client.get(FEEDS["floods"])
    r.raise_for_status()
    items = r.json().get("items", [])
    summary = summarise_floods(items)
    previous = snapshot["feeds"].get("floods", {})
    if previous.get("severe") is not None and summary["severe"] > previous["severe"]:
        note_change("floods", "severe",
                    f"Environment Agency: severe flood warnings now {summary['severe']}",
                    level=1)
    for area in summary["areas"]:
        key = f"{area['level']}:{area['area']}"
        if area["level"] <= 2 and key not in events_seen:
            events_seen.add(key)
            note_change("floods", key, f"{area['area']} — level {area['level']}", level=area["level"])
    summary["checked_utc"] = utc_now()
    snapshot["feeds"]["floods"] = summary


async def poll_quakes(client: httpx.AsyncClient) -> None:
    r = await client.get(FEEDS["quakes"])
    r.raise_for_status()
    feats = r.json().get("features", [])
    big = [f for f in feats if (f.get("properties") or {}).get("mag", 0) >= 4.5]
    for f in big:
        p = f["properties"]
        if f["id"] in events_seen:
            continue
        events_seen.add(f["id"])
        note_change("quake", f["id"],
                    f"M{p['mag']:.1f} {p.get('place')}", level=1 if p["mag"] >= 6 else 2)
    snapshot["feeds"]["quakes"] = {
        "count_last_hour": len(feats),
        "at_or_above_4_5": len(big),
        "largest": max((f["properties"]["mag"] for f in feats), default=None),
        "checked_utc": utc_now(),
    }


async def poll_events(client: httpx.AsyncClient) -> None:
    r = await client.get(FEEDS["events"])
    r.raise_for_status()
    events = r.json().get("events", [])
    snapshot["feeds"]["events"] = {
        "open": len(events),
        "titles": [e.get("title") for e in events[:25]],
        "checked_utc": utc_now(),
    }


async def feed_loop() -> None:
    async with httpx.AsyncClient(timeout=20, headers={"User-Agent": UA}) as client:
        tick = 0
        while True:
            for name, fn in (("floods", poll_floods), ("quakes", poll_quakes)):
                try:
                    await fn(client)
                except Exception as exc:
                    snapshot["feeds"].setdefault(name, {})["error"] = type(exc).__name__
            if tick % 8 == 0:  # natural events move on a slower clock than warnings
                try:
                    await poll_events(client)
                except Exception as exc:
                    snapshot["feeds"].setdefault("events", {})["error"] = type(exc).__name__
            tick += 1
            await asyncio.sleep(FEED_INTERVAL)


def measure(raw: bytes) -> dict:
    im = Image.open(io.BytesIO(raw)).convert("RGB")
    small = im.resize((176, 144))
    grey = small.convert("L")
    stat = ImageStat.Stat(grey)
    edges = ImageStat.Stat(grey.filter(ImageFilter.FIND_EDGES))
    sat = ImageStat.Stat(small.convert("HSV").split()[1]).mean[0]
    return {
        "brightness": round(stat.mean[0], 1),
        "contrast": round(stat.stddev[0], 1),
        "edge_detail": round(edges.mean[0], 2),
        "colour": round(sat, 1),
    }


def band(m: dict, base: dict | None) -> str:
    if m["brightness"] < 35:
        return "night"
    if m["brightness"] > 205 and m["colour"] < 40:
        return "bright and colourless"
    if not base:
        return "daylight"
    if m["edge_detail"] < base["edge_detail"] * 0.72 or m["contrast"] < base["contrast"] * 0.7:
        return "flatter than usual"
    if m["edge_detail"] > base["edge_detail"] * 1.35:
        return "sharper than usual"
    return "about normal"


def load_cameras() -> list[dict]:
    """A curated slice of the registry, not the whole thing.

    Public cameras are lent to us. Reading a few hundred politely is reasonable;
    reading thousands every thirty seconds is not, and would get the project
    blocked by the very people publishing the data.
    """
    path = ROOT.parent / "data" / "cameras.json"
    if not path.exists():
        return []
    registry = json.loads(path.read_text())
    flat = []
    for net in registry.get("networks", []):
        flat.extend(net.get("cameras", []))
    if len(flat) <= CAMERA_MAX:
        return flat
    step = max(1, len(flat) // CAMERA_MAX)
    return flat[::step][:CAMERA_MAX]


async def camera_loop() -> None:
    cameras = load_cameras()
    if not cameras:
        print("no cameras in the registry; camera loop idle", flush=True)
        return
    offset = 0
    async with httpx.AsyncClient(timeout=15, headers={"User-Agent": UA}) as client:
        while True:
            batch = [cameras[(offset + i) % len(cameras)] for i in range(min(CAMERA_BATCH, len(cameras)))]
            offset = (offset + len(batch)) % len(cameras)
            readings = []
            for cam in batch:
                try:
                    r = await client.get(cam["image_url"])
                    r.raise_for_status()
                    m = measure(r.content)
                except Exception:
                    continue
                key = cam["id"]
                entries = history.setdefault(key, [])
                day = [e for e in entries if e["brightness"] >= 45]
                base = None
                if len(day) >= 3:
                    base = {
                        "edge_detail": statistics.median(e["edge_detail"] for e in day),
                        "contrast": statistics.median(e["contrast"] for e in day),
                    }
                entries.append({"t": utc_now(), **m})
                del entries[:-500]
                readings.append({
                    "id": key, "name": cam.get("name"), "image_url": cam["image_url"],
                    "band": band(m, base), "measured": m, "baseline": base,
                })
                await asyncio.sleep(0.15)  # be a good guest
            snapshot["cameras"] = {"sampled": len(readings), "readings": readings,
                                   "checked_utc": utc_now()}
            save_history()
            await asyncio.sleep(CAMERA_INTERVAL)


async def snapshot_writer() -> None:
    while True:
        snapshot["generated_utc"] = utc_now()
        SNAPSHOT_FILE.write_text(json.dumps(snapshot, indent=1))
        await asyncio.sleep(5)


async def serve() -> None:
    import uvicorn
    from starlette.applications import Starlette
    from starlette.responses import JSONResponse, PlainTextResponse
    from starlette.routing import Route

    async def current(_request):
        return JSONResponse(snapshot)

    async def health(_request):
        return PlainTextResponse("ok " + (snapshot.get("generated_utc") or "starting"))

    app = Starlette(routes=[Route("/snapshot.json", current), Route("/health", health)])
    config = uvicorn.Config(app, host="0.0.0.0", port=PORT, log_level="warning")
    await uvicorn.Server(config).serve()


async def main() -> None:
    load_history()
    await asyncio.gather(feed_loop(), camera_loop(), snapshot_writer(), serve())


if __name__ == "__main__":
    asyncio.run(main())
