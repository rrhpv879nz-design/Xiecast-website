#!/usr/bin/env python3
"""Three test lanes that read the site, check the data and learn from each run.

Reader      opens every local page and checks its title, language and local assets.
Consistency checks the flight, airport and sky JSON against each other.
Learner     compares this run with the previous run and records new, known and fixed issues.

The lanes are deterministic. They do not invent facts and they do not need an LLM.
The report is data/ai-test-report.json; the memory is data/ai-test-memory.json.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
REPORT = DATA / "ai-test-report.json"
MEMORY = DATA / "ai-test-memory.json"

REQUIRED_DATA = (
    "airport-status-summary.json",
    "airport-traffic.json",
    "flight-eta-list.json",
    "flight-forecast.json",
    "flights-uk.json",
)

STALE_SECONDS = 3600


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def iso(value: datetime) -> str:
    return value.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def parse_time(value):
    if not value:
        return None
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00")).astimezone(timezone.utc)
    except ValueError:
        return None


def load_json(name, default):
    try:
        return json.loads((DATA / name).read_text())
    except (OSError, ValueError):
        return default


class Run:
    def __init__(self):
        self.checks = {"reader": 0, "consistency": 0}
        self.passed = {"reader": 0, "consistency": 0}
        self.issues = []

    def check(self, lane, ok, severity, key, area, message):
        self.checks[lane] += 1
        if ok:
            self.passed[lane] += 1
            return
        digest = hashlib.sha1(f"{lane}:{key}".encode()).hexdigest()[:10]
        self.issues.append({
            "id": f"{lane}:{digest}",
            "lane": lane,
            "severity": severity,
            "area": area,
            "message": message,
        })


def local_target(value):
    value = (value or "").strip()
    if not value or value.startswith(("#", "?", "/", "mailto:", "tel:", "javascript:", "data:")):
        return None
    if any(ch in value for ch in " \"'`+{}"):
        return None
    parsed = urlparse(value)
    if parsed.scheme or parsed.netloc:
        return None
    path = parsed.path
    if not path:
        return None
    return (ROOT / path).resolve()


def reader(run):
    pages = sorted(p for p in ROOT.glob("*.html") if p.is_file())
    for page in pages:
        name = page.name
        if name.endswith("-test.html"):
            continue
        text = page.read_text(errors="replace")
        run.check("reader", len(text) > 500, "high", "short-page", name, f"{name} is too short to be a real page")
        run.check("reader", "<title>" in text and "</title>" in text, "medium", "title", name, f"{name} has no title")
        run.check("reader", re.search(r'<html[^>]+lang="[a-z]{2}', text) is not None, "low", "lang", name, f"{name} has no language tag")
        if name not in {"hazards.html"}:
            run.check("reader", "i18n/i18n-v2.js" in text, "low", "i18n", name, f"{name} does not load the shared language file")
        for attr in re.findall(r'(?:href|src)="([^"]+)"', text):
            target = local_target(attr)
            if target is None:
                continue
            run.check("reader", target.exists(), "high", f"asset:{attr}", name, f"{name} points at missing file {attr}")

    for name in REQUIRED_DATA:
        path = DATA / name
        run.check("reader", path.exists(), "high", f"data:{name}", "data", f"required data file {name} is missing")
        if not path.exists():
            continue
        try:
            json.loads(path.read_text())
        except ValueError as exc:
            run.check("reader", False, "high", f"json:{name}", "data", f"{name} is not valid JSON: {exc}")

    for name in ("flight-eta-list.json", "flight-forecast.json", "airport-traffic.json", "airport-status-summary.json"):
        payload = load_json(name, {})
        stamp = parse_time(payload.get("generated_utc"))
        age = (now_utc() - stamp).total_seconds() if stamp else None
        run.check("reader", age is not None and age <= STALE_SECONDS, "medium", f"stale:{name}", name, f"{name} is older than one hour or has no timestamp")
        if age is not None:
            run.check("reader", age >= -300, "medium", f"future:{name}", name, f"{name} has a timestamp in the future")


def consistency(run):
    summary = load_json("airport-status-summary.json", {})
    eta = load_json("flight-eta-list.json", {})
    forecast = load_json("flight-forecast.json", {})
    traffic = load_json("airport-traffic.json", {})
    status = load_json("airport-status.json", {})

    board = status.get("flights", [])
    summary_flights = summary.get("flights", [])
    aircraft = eta.get("aircraft", [])
    forecast_flights = forecast.get("flights", [])

    summary_counts = summary.get("counts", {})
    traffic_counts = traffic.get("counts", {})
    run.check("consistency", summary_counts.get("flights", 0) > 0, "high", "summary-flights", "airport-status-summary", "summary has no board flight count")
    run.check("consistency", len(summary_flights) == summary_counts.get("delayed", 0) + summary_counts.get("cancelled", 0), "medium", "summary-rows", "airport-status-summary", "summary rows are not the delayed and cancelled rows")
    run.check("consistency", not (summary.get("errors") or status.get("errors")), "medium", "board-errors", "airport-status-summary", f"board reported errors: {summary.get('errors') or status.get('errors')}")

    if board:
        run.check("consistency", summary_counts.get("flights") == len(board), "high", "summary-board", "airport-status-summary", f"summary says {summary_counts.get('flights')} board rows but the board has {len(board)}")
        run.check("consistency", summary_counts.get("delayed") == sum(1 for r in board if r.get("status_class") == "delayed"), "medium", "summary-delayed", "airport-status-summary", "summary delayed count does not match the board")
        run.check("consistency", summary_counts.get("cancelled") == sum(1 for r in board if r.get("status_class") == "cancelled"), "medium", "summary-cancelled", "airport-status-summary", "summary cancelled count does not match the board")
        board_codes = {r.get("airport") for r in board if r.get("airport")}
        run.check("consistency", board_codes <= set(traffic.get("airports", {})), "high", "board-airports", "airport-traffic", f"board airports missing from traffic view: {sorted(board_codes - set(traffic.get('airports', {})))}")

    run.check("consistency", eta.get("counts", {}).get("airborne") == len(aircraft), "high", "eta-count", "flight-eta", "airborne count does not match the aircraft list")
    run.check("consistency", eta.get("counts", {}).get("with_eta") == sum(1 for a in aircraft if a.get("eta_utc")), "medium", "eta-with-eta", "flight-eta", "with_eta count does not match the aircraft list")

    codes = set(traffic.get("airports", {}))
    run.check("consistency", traffic_counts.get("airports") == len(codes), "medium", "traffic-airports", "airport-traffic", "airport count does not match the airport map")
    run.check("consistency", traffic_counts.get("airborne") == len(aircraft), "high", "traffic-airborne", "airport-traffic", "traffic airborne count does not match the ETA list")
    run.check("consistency", 0 < traffic_counts.get("board_departures", 0) <= summary_counts.get("flights", 0), "medium", "traffic-board", "airport-traffic", "traffic board count is zero or larger than the official board")
    run.check("consistency", traffic_counts.get("board_delayed") == summary_counts.get("delayed", 0), "medium", "traffic-delayed", "airport-traffic", "traffic delayed count does not match the summary")
    run.check("consistency", traffic_counts.get("board_cancelled") == summary_counts.get("cancelled", 0), "medium", "traffic-cancelled", "airport-traffic", "traffic cancelled count does not match the summary")

    traffic_board = sum((a.get("board") or {}).get("total", 0) for a in traffic.get("airports", {}).values())
    run.check("consistency", traffic_board == traffic_counts.get("board_departures"), "medium", "traffic-total", "airport-traffic", "per-airport board totals do not add up")

    inbound = 0
    outbound = 0
    for item in aircraft:
        origin = (item.get("origin") or {}).get("iata")
        destination = (item.get("destination") or {}).get("iata")
        if destination in codes:
            inbound += 1
        if origin in codes:
            outbound += 1
    traffic_in = sum((a.get("sky") or {}).get("inbound", 0) for a in traffic.get("airports", {}).values())
    traffic_out = sum((a.get("sky") or {}).get("outbound", 0) for a in traffic.get("airports", {}).values())
    run.check("consistency", traffic_in == inbound, "medium", "traffic-inbound", "airport-traffic", f"traffic inbound {traffic_in} does not match ETA routes {inbound}")
    run.check("consistency", traffic_out == outbound, "medium", "traffic-outbound", "airport-traffic", f"traffic outbound {traffic_out} does not match ETA routes {outbound}")

    run.check("consistency", forecast.get("counts", {}).get("future") == len(forecast_flights), "low", "forecast-future", "flight-forecast", "forecast future count does not match its rows")
    run.check("consistency", forecast.get("counts", {}).get("observed", 0) <= len(forecast_flights), "low", "forecast-observed", "flight-forecast", "forecast observed count is larger than its rows")
    tail_labels = {row.get("tail_confidence") for row in forecast_flights}
    run.check("consistency", "fleet" in tail_labels or forecast.get("counts", {}).get("tail_known", 0) > 0 or not any(a.get("registration") for a in aircraft), "low", "forecast-tail", "flight-forecast", "forecast has no tail label although the airborne list has registrations")

    if board:
        bad_classes = [r for r in board if r.get("status_class") in (None, "", "unknown")]
        run.check("consistency", not bad_classes, "low", "board-unknown", "airport-status", f"{len(bad_classes)} board rows still have an unknown status class")

    brain = load_json("second-brain.json", {})
    brief = ROOT / "data" / "second-brain-brief.md"
    brief_text = brief.read_text(errors="replace") if brief.exists() else ""
    run.check("consistency", len(brief_text) > 300 and "XIE second-brain brief" in brief_text, "high", "brain-brief", "second-brain", "the compact second-brain brief is missing or empty")
    run.check("consistency", brief.exists() and (now_utc().timestamp() - brief.stat().st_mtime) <= STALE_SECONDS, "medium", "brain-brief-stale", "second-brain", "the compact second-brain brief is older than one hour")
    brain_pages = {page.get("path") for page in brain.get("pages", [])}
    local_pages = {page.name for page in ROOT.glob("*.html")}
    run.check("consistency", brain.get("counts", {}).get("facts", 0) > 0, "medium", "brain-facts", "second-brain", "the second brain has no facts")
    run.check("consistency", brain_pages == local_pages, "medium", "brain-pages", "second-brain", f"the second brain page map is out of date: {sorted(local_pages - brain_pages)} missing, {sorted(brain_pages - local_pages)} extra")
    brain_stamp = parse_time(brain.get("generated_utc"))
    brain_age = (now_utc() - brain_stamp).total_seconds() if brain_stamp else None
    run.check("consistency", brain_age is not None and brain_age <= STALE_SECONDS, "medium", "brain-stale", "second-brain", "the second brain is older than one hour or has no timestamp")

def learner(run):
    previous = load_json("ai-test-memory.json", {})
    previous_issues = previous.get("issues", {})
    previous_ids = set(previous_issues)
    current_ids = {issue["id"] for issue in run.issues}
    now = iso(now_utc())

    new = [issue for issue in run.issues if issue["id"] not in previous_ids]
    known = [issue for issue in run.issues if issue["id"] in previous_ids]
    resolved = [
        {"id": key, "message": value.get("message"), "severity": value.get("severity"), "lane": value.get("lane"), "area": value.get("area")}
        for key, value in previous_issues.items() if key not in current_ids
    ]

    issues = {}
    for issue in run.issues:
        old = previous_issues.get(issue["id"], {})
        issues[issue["id"]] = {
            **issue,
            "first_seen": old.get("first_seen", now),
            "last_seen": now,
            "seen_count": int(old.get("seen_count", 0)) + 1,
        }

    history = list(previous.get("history", []))[-19:]
    history.append({
        "run_utc": now,
        "checks": run.checks,
        "passed": run.passed,
        "failed": len(run.issues),
        "new": len(new),
        "known": len(known),
        "resolved": len(resolved),
    })

    memory = {
        "updated_utc": now,
        "runs": int(previous.get("runs", 0)) + 1,
        "issues": issues,
        "resolved": (list(previous.get("resolved", [])) + resolved)[-20:],
        "history": history,
    }
    MEMORY.write_text(json.dumps(memory, indent=2, sort_keys=True) + "\n")

    lanes = {}
    for lane in ("reader", "consistency"):
        lanes[lane] = {
            "checks": run.checks[lane],
            "passed": run.passed[lane],
            "failed": run.checks[lane] - run.passed[lane],
        }
    lanes["learner"] = {
        "checks": len(run.issues) + len(resolved),
        "passed": len(resolved),
        "failed": len(new),
        "new": len(new),
        "known": len(known),
        "resolved": len(resolved),
    }
    severity = {level: sum(1 for i in run.issues if i["severity"] == level) for level in ("high", "medium", "low")}
    brain = load_json("second-brain.json", {})
    report = {
        "generated_utc": now,
        "second_brain": {
            "generated_utc": brain.get("generated_utc"),
            "counts": brain.get("counts", {}),
            "brief": "data/second-brain-brief.md",
        },
        "team": "Three automated test lanes: Reader, Consistency and Learner. They read the site and data, compare each run with the previous run, and remember new, known and fixed issues. The checks are deterministic; no LLM is used.",
        "run": memory["runs"],
        "lanes": lanes,
        "summary": {
            "checks": sum(run.checks.values()),
            "passed": sum(run.passed.values()),
            "failed": len(run.issues),
            "high": severity["high"],
            "medium": severity["medium"],
            "low": severity["low"],
            "new": len(new),
            "known": len(known),
            "resolved": len(resolved),
        },
        "issues": run.issues,
        "learning": {
            "new": new,
            "known": known,
            "resolved": resolved,
        },
        "history": history,
    }
    REPORT.write_text(json.dumps(report, indent=2, sort_keys=True) + "\n")
    return report


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--strict", action="store_true", help="exit 1 when a high-severity issue is found")
    args = parser.parse_args()
    run = Run()
    reader(run)
    consistency(run)
    report = learner(run)
    s = report["summary"]
    print(f"run {report['run']}: {s['passed']}/{s['checks']} checks passed, {s['failed']} issues ({s['high']} high, {s['medium']} medium, {s['low']} low)")
    print(f"learning: {s['new']} new, {s['known']} known, {s['resolved']} resolved")
    for issue in run.issues[:20]:
        print(f"  [{issue['severity']}] {issue['area']}: {issue['message']}")
    if args.strict and s["high"]:
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
