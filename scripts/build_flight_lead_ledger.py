#!/usr/bin/env python3
"""Build the running lead-time ledger from the status and prediction history.

The comparison file is a snapshot of the current board. This ledger keeps the
whole recorded history, so a lead time can be measured once and kept. A flight
counts as "flagged before the board" only when our prediction was written
before the airport first showed that flight as delayed or cancelled.
"""
from __future__ import annotations

import argparse
import json
import statistics
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STATUS_HISTORY = ROOT / "data" / "airport-status-history.jsonl"
PREDICTION_HISTORY = ROOT / "data" / "flight-predictions-history.jsonl"
OUT = ROOT / "data" / "flight-lead-ledger.json"
DISRUPTED = ("delayed", "cancelled")
MAX_CASES = 300
NOTE = (
    "Positive lead means our prediction was written before the airport board "
    "first showed that flight as delayed or cancelled. A flight the board had "
    "already flagged when we predicted is counted as after, not as a lead. "
    "This is a measurement, not a guarantee, and the board remains the "
    "official source."
)


def parse(value):
    if not value:
        return None
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None


def key_of(row):
    return "|".join(
        (
            str(row.get("airport") or ""),
            str(row.get("flight_id") or ""),
            str(row.get("scheduled_local") or ""),
        )
    )


def read_jsonl(path):
    if not path.exists():
        return
    with path.open(encoding="utf-8", errors="ignore") as handle:
        for line in handle:
            line = line.strip()
            if not line:
                continue
            try:
                yield json.loads(line)
            except json.JSONDecodeError:
                continue


def collect(status_history, prediction_history):
    official = {}
    board = {}
    for row in read_jsonl(status_history):
        key = key_of(row)
        when = parse(row.get("observed_utc"))
        if not key or when is None:
            continue
        board.setdefault(key, []).append((when, row.get("status_class"), row.get("status")))
        if row.get("status_class") in DISRUPTED:
            seen = official.get(key)
            if seen is None or when < seen["when"]:
                official[key] = {
                    "when": when,
                    "status_class": row.get("status_class"),
                    "status": row.get("status"),
                    "delay_minutes": row.get("delay_minutes"),
                    "scheduled_local": row.get("scheduled_local"),
                }

    predictions = {}
    for row in read_jsonl(prediction_history):
        key = key_of(row)
        when = parse(row.get("predicted_utc") or row.get("observed_utc"))
        if not key or when is None:
            continue
        seen = predictions.get(key)
        if seen is None or when < seen["when"]:
            predictions[key] = {
                "when": when,
                "confidence": row.get("confidence"),
                "late_minutes": row.get("late_minutes"),
                "message": row.get("message"),
                "board_at_prediction": row.get("official_status_at_prediction"),
            }
    return official, predictions, board


def board_state_before(board_rows, moment):
    state = None
    for when, status_class, status in sorted(board_rows or [], key=lambda item: item[0]):
        if when > moment:
            break
        state = (status_class, status)
    return state


def build(official, predictions, board):
    cases = []
    for key, record in official.items():
        airport, flight_id, scheduled = key.split("|", 2)
        prediction = predictions.get(key)
        case = {
            "airport": airport,
            "flight_id": flight_id,
            "scheduled_local": scheduled,
            "official_status_class": record["status_class"],
            "official_status": record["status"],
            "official_first_seen_utc": record["when"].strftime("%Y-%m-%dT%H:%M:%SZ"),
            "official_delay_minutes": record["delay_minutes"],
            "our_first_seen_utc": None,
            "our_confidence": None,
            "board_when_we_predicted": None,
            "lead_minutes": None,
            "verdict": "never_flagged",
        }
        if prediction:
            lead = int(round((record["when"] - prediction["when"]).total_seconds() / 60))
            state = board_state_before(board.get(key), prediction["when"])
            case.update(
                {
                    "our_first_seen_utc": prediction["when"].strftime("%Y-%m-%dT%H:%M:%SZ"),
                    "our_confidence": prediction["confidence"],
                    "board_when_we_predicted": state[1] if state else None,
                    "lead_minutes": lead,
                    "verdict": "before" if lead > 0 else "after",
                }
            )
            if state and state[0] in DISRUPTED and lead > 0:
                case["verdict"] = "after"
                case["note"] = "Board already showed the disruption when we predicted."
        cases.append(case)

    cases.sort(key=lambda item: item["official_first_seen_utc"], reverse=True)
    return cases


def summarise(cases):
    before = [c for c in cases if c["verdict"] == "before"]
    after = [c for c in cases if c["verdict"] == "after"]
    never = [c for c in cases if c["verdict"] == "never_flagged"]
    leads = [c["lead_minutes"] for c in before]
    by_airport = {}
    for case in cases:
        row = by_airport.setdefault(
            case["airport"] or "?",
            {"disruptions": 0, "before": 0, "best_lead_minutes": None},
        )
        row["disruptions"] += 1
        if case["verdict"] == "before":
            row["before"] += 1
            best = row["best_lead_minutes"]
            row["best_lead_minutes"] = case["lead_minutes"] if best is None else max(best, case["lead_minutes"])
    return {
        "official_disruptions": len(cases),
        "flagged_before_board": len(before),
        "flagged_after_board": len(after),
        "never_flagged": len(never),
        "median_lead_minutes": int(statistics.median(leads)) if leads else None,
        "best_lead_minutes": max(leads) if leads else None,
        "by_airport": by_airport,
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--status-history", type=Path, default=STATUS_HISTORY)
    parser.add_argument("--prediction-history", type=Path, default=PREDICTION_HISTORY)
    parser.add_argument("--out", type=Path, default=OUT)
    args = parser.parse_args()

    official, predictions, board = collect(args.status_history, args.prediction_history)
    cases = build(official, predictions, board)
    summary = summarise(cases)
    payload = {
        "generated_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source": "airport-status-history.jsonl and flight-predictions-history.jsonl",
        "note": NOTE,
        "summary": summary,
        "cases": cases[:MAX_CASES],
    }
    args.out.write_text(json.dumps(payload, indent=1) + "\n")
    print(
        "disruptions={official_disruptions} before={flagged_before_board} "
        "after={flagged_after_board} never={never_flagged} "
        "median_lead={median_lead_minutes} best={best_lead_minutes}".format(**summary)
    )


if __name__ == "__main__":
    main()
