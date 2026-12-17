#!/usr/bin/env python3
"""Build horse and greyhound bloodline chains from published race tables.

Each chain keeps the winner, sire, dam, race, year and the source page URL.
Rows with only one published parent are counted but not written as a chain.
No parent is inferred.
"""
from __future__ import annotations

import datetime as dt
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "data" / "sports" / "wiki-race-winners.json"


def build(kind: str, races: list[dict]) -> dict:
    chains = []
    partial = 0
    for race in races:
        if race.get("kind") != kind:
            continue
        for row in race.get("rows", []):
            sire = (row.get("sire") or "").strip()
            dam = (row.get("dam") or "").strip()
            if not sire or not dam:
                if sire or dam:
                    partial += 1
                continue
            chains.append({
                "horse": row.get("winner"),
                "race": race.get("name"),
                "year": row.get("year"),
                "sire": sire,
                "dam": dam,
                "nodes": [sire, row.get("winner"), dam],
                "source": race.get("page_url"),
                "bloodline_source": row.get("bloodline_source"),
            })
    return {
        "schema": 1,
        "kind": f"sports-{kind}-bloodlines",
        "generated_utc": dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        "source": "English Wikipedia race pages",
        "licence": "CC BY-SA 4.0",
        "note": "A chain exists only when the source published both a sire and a dam. No parent is inferred.",
        "counts": {
            "chains": len(chains),
            "partial_parent_rows": partial,
            "races": len({c["race"] for c in chains}),
        },
        "chains": chains,
    }


def main() -> int:
    payload = json.loads(SRC.read_text())
    for kind, name in (("horse", "horse-bloodlines.json"), ("greyhound", "greyhound-bloodlines.json")):
        out = build(kind, payload.get("races", []))
        path = ROOT / "data" / "sports" / name
        path.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n")
        print(f"{name}: {out['counts']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
