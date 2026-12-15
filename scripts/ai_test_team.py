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

    for name in ("flight-eta-list.json", "flight-forecast.json", "airport-traffic.json", "airport-status-summary.json", "flight-verifications.json"):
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
    run.check("consistency", not summary.get("errors"), "medium", "board-errors", "airport-status-summary", f"board reported errors: {summary.get('errors')}")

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

    verifications = load_json("flight-verifications.json", {})
    alerts = load_json("flight-alerts.json", {})
    vchecks = verifications.get("checks", [])
    alert_ids = {a.get("id") for a in alerts.get("alerts", [])}
    run.check("consistency", verifications.get("counts", {}).get("alerts") == len(alerts.get("alerts", [])), "high", "verification-count", "flight-verifications", "the official check does not cover every ADS-B alert")
    run.check("consistency", {c.get("alert_id") for c in vchecks} == alert_ids, "medium", "verification-ids", "flight-verifications", "the official check has alert IDs that do not match the alert list")
    allowed = {"official_cancelled", "official_delayed", "official_on_time", "unverified"}
    run.check("consistency", all(c.get("official_status") in allowed for c in vchecks), "high", "verification-status", "flight-verifications", "an official check has an unknown status")
    bad_cancel = [c for c in vchecks if c.get("official_status") == "official_cancelled" and (not c.get("official_source_url") or "cancel" not in str(c.get("official_label", "")).lower())]
    run.check("consistency", not bad_cancel, "high", "verification-cancel", "flight-verifications", f"{len(bad_cancel)} cancellation claims have no official source or cancellation label")
    bad_unverified = [c for c in vchecks if c.get("official_status") == "unverified" and c.get("official_source_url")]
    run.check("consistency", not bad_unverified, "medium", "verification-unverified", "flight-verifications", f"{len(bad_unverified)} unverified checks still carry an official source")
    vstamp = parse_time(verifications.get("generated_utc"))
    vage = (now_utc() - vstamp).total_seconds() if vstamp else None
    run.check("consistency", vage is not None and vage <= STALE_SECONDS, "medium", "verification-stale", "flight-verifications", "the official check is older than one hour or has no timestamp")

    cameras = load_json("cameras.json", {})
    observations = load_json("camera-observations.json", {})
    camera_networks = cameras.get("networks", [])
    camera_total = cameras.get("total_cameras", 0)
    run.check("consistency", camera_total > 0, "high", "camera-total", "cameras", "the camera registry has no cameras")
    run.check("consistency", camera_total == sum(n.get("count", 0) for n in camera_networks), "medium", "camera-counts", "cameras", "network counts do not add up to the registry total")
    run.check("consistency", camera_total == sum(len(n.get("cameras", [])) for n in camera_networks), "medium", "camera-rows", "cameras", "network camera lists do not add up to the registry total")
    for net in camera_networks:
        name = net.get("name") or net.get("key") or "network"
        run.check("consistency", str(net.get("terms", "")).startswith("https://"), "medium", "camera-terms", name, f"{name} has no https terms link")
        run.check("consistency", net.get("count", 0) == len(net.get("cameras", [])), "medium", "camera-net-count", name, f"{name} count does not match its camera list")
        bad = [c for c in net.get("cameras", []) if not str(c.get("image_url", "")).startswith("https://") or "example.com" in str(c.get("image_url", "")) or "placeholder" in str(c.get("image_url", "")).lower()]
        run.check("consistency", not bad, "high", "camera-images", name, f"{name} has {len(bad)} cameras without a real https image URL")
    registry_stamp = parse_time(cameras.get("generated_utc"))
    registry_age = (now_utc() - registry_stamp).total_seconds() if registry_stamp else None
    run.check("consistency", registry_age is not None and registry_age <= 172800, "medium", "camera-stale", "cameras", "the camera registry is older than 48 hours or has no timestamp")
    run.check("consistency", observations.get("registry_total") == camera_total, "high", "camera-observation-total", "cameras", f"camera observations cover {observations.get('registry_total')} cameras but the registry has {camera_total}")
    run.check("consistency", observations.get("sampled", 0) > 0 and len(observations.get("cameras", [])) > 0, "medium", "camera-sample", "cameras", "camera observations contain no sample")
    obs_stamp = parse_time(observations.get("generated_utc"))
    obs_age = (now_utc() - obs_stamp).total_seconds() if obs_stamp else None
    run.check("consistency", obs_age is not None and obs_age <= 21600, "medium", "camera-observation-stale", "cameras", "camera observations are older than six hours or have no timestamp")

    workforce = load_json("ai-workforce-report.json", {})
    ws = workforce.get("summary", {})
    run.check("consistency", ws.get("agents") == 7, "high", "workforce-agents", "ai-workforce", "the workforce report does not have seven agents")
    run.check("consistency", ws.get("workers") == 5, "high", "workforce-workers", "ai-workforce", "the workforce does not have five voting workers")
    run.check("consistency", ws.get("manager") == 1 and ws.get("red_team") == 1, "high", "workforce-separate", "ai-workforce", "the manager or red team is missing")
    run.check("consistency", ws.get("passing", 0) >= 5 and ws.get("failing", 0) == 0 and ws.get("passing") == ws.get("active_workloads"), "high", "workforce-passing", "ai-workforce", "one or more active worker jobs is failing")
    run.check("consistency", ws.get("concepts", 0) >= 2, "medium", "workforce-concepts", "ai-workforce", "the workforce report does not group work by concept")
    run.check("consistency", ws.get("active_workloads", 0) >= 5, "high", "workforce-workloads", "ai-workforce", "there are fewer than five active worker workloads")
    run.check("consistency", ws.get("assigned", 0) >= 5, "high", "workforce-assigned", "ai-workforce", "an active worker workload has no owner")
    workers = [a for a in workforce.get("agents", []) if a.get("role") == "worker"]
    run.check("consistency", len(workers) == 5 and all(a.get("status") == "pass" for a in workers), "high", "workforce-agent-status", "ai-workforce", "a voting worker has no passing workload")
    active_concepts = {c.get("id") for c in workforce.get("concepts", []) if c.get("status") == "active"}
    run.check("consistency", {"xieflight", "xiecamera"} <= active_concepts, "high", "workforce-concept-scope", "ai-workforce", "XieFlight and XieCamera are not both active concepts")
    run.check("consistency", ws.get("schedule_jobs", 0) >= 5, "high", "workforce-schedule", "ai-workforce", "the schedule has fewer than five jobs")
    run.check("consistency", ws.get("schedule_passed", 0) >= 5, "high", "workforce-schedule-pass", "ai-workforce", "fewer than five scheduled jobs passed")
    run.check("consistency", ws.get("picked_up", 0) >= 1, "high", "workforce-pickup", "ai-workforce", "no agent picked up a job after finishing one")
    run.check("consistency", ws.get("schedule_failed", 0) == 0, "high", "workforce-schedule-fail", "ai-workforce", "a scheduled job failed")
    vote = workforce.get("vote", {})
    run.check("consistency", vote.get("voters") == 5, "high", "vote-voters", "ai-workforce", "the vote does not have five workers")
    run.check("consistency", vote.get("manager_tier") == 2, "medium", "vote-manager-tier", "ai-workforce", "the manager is not tier 2")
    run.check("consistency", vote.get("manager_review_required") is True and vote.get("autonomous_send") is False, "high", "vote-supervisor", "ai-workforce", "the manager can send without a human")
    run.check("consistency", vote.get("decision") in ("propose_publish", "review", "escalate", "block"), "high", "vote-decision", "ai-workforce", "the vote has no valid decision")
    ai = workforce.get("ai", {})
    manager_ai = ai.get("manager", {})
    red_ai = ai.get("red_team", {})
    run.check("consistency", manager_ai.get("status") in ("ok", "rules_only"), "high", "ai-manager-call", "ai-workforce", "the manager model call failed")
    run.check("consistency", red_ai.get("status") in ("ok", "rules_only"), "high", "ai-red-team-call", "ai-workforce", "the red-team model call failed")
    run.check("consistency", manager_ai.get("status") != "ok" or manager_ai.get("recommended_decision") in ("propose_publish", "review", "escalate", "block"), "high", "ai-manager-output", "ai-workforce", "the manager model returned no valid decision")
    run.check("consistency", red_ai.get("status") != "ok" or isinstance(red_ai.get("challenge"), bool), "high", "ai-red-team-output", "ai-workforce", "the red-team model returned no boolean challenge")
    history = load_json("ai-workforce-history.json", [])
    run.check("consistency", isinstance(history, list) and len(history) >= 1, "medium", "workforce-history", "ai-workforce", "the model run history is empty")
    last_run = history[0] if isinstance(history, list) and history else {}
    run.check("consistency", last_run.get("generated_utc") == workforce.get("generated_utc"), "medium", "workforce-history-latest", "ai-workforce", "the model run history does not match the latest report")
    local = load_json("local-models.json", {})
    local_models = local.get("models", [])
    run.check("consistency", len(local_models) == 2, "high", "local-model-count", "local-models", "the local model manifest does not list two models")
    run.check("consistency", {m.get("role") for m in local_models} == {"manager", "red_team"}, "high", "local-model-roles", "local-models", "the local models are not split into manager and red team")
    run.check("consistency", sum(m.get("bytes", 0) for m in local_models) == local.get("total_bytes"), "medium", "local-model-size", "local-models", "the local model byte sizes do not add up")
    run.check("consistency", all(len(m.get("sha256", "")) == 64 for m in local_models), "medium", "local-model-hash", "local-models", "a local model has no SHA-256")
    run.check("consistency", local.get("download", {}).get("status") == "complete", "medium", "local-model-download", "local-models", "the local model download is not marked complete")
    run.check("consistency", workforce.get("autonomy", {}).get("current_tier") == 2 and workforce.get("autonomy", {}).get("target_tier") == 3, "medium", "workforce-tier", "ai-workforce", "the autonomy tier is not 2 now and 3 target")
    run.check("consistency", workforce.get("autonomy", {}).get("tier_3_ready") is False, "medium", "workforce-ready", "ai-workforce", "tier 3 is claimed ready before it is proven")
    wstamp = parse_time(workforce.get("generated_utc"))
    wage = (now_utc() - wstamp).total_seconds() if wstamp else None
    run.check("consistency", wage is not None and wage <= STALE_SECONDS, "medium", "workforce-stale", "ai-workforce", "the workforce report is older than one hour or has no timestamp")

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
    verifications = load_json("flight-verifications.json", {})
    alerts = load_json("flight-alerts.json", {})
    vchecks = verifications.get("checks", [])
    alert_ids = {a.get("id") for a in alerts.get("alerts", [])}
    run.check("consistency", verifications.get("counts", {}).get("alerts") == len(alerts.get("alerts", [])), "high", "verification-count", "flight-verifications", "the official check does not cover every ADS-B alert")
    run.check("consistency", {c.get("alert_id") for c in vchecks} == alert_ids, "medium", "verification-ids", "flight-verifications", "the official check has alert IDs that do not match the alert list")
    allowed = {"official_cancelled", "official_delayed", "official_on_time", "unverified"}
    run.check("consistency", all(c.get("official_status") in allowed for c in vchecks), "high", "verification-status", "flight-verifications", "an official check has an unknown status")
    bad_cancel = [c for c in vchecks if c.get("official_status") == "official_cancelled" and (not c.get("official_source_url") or "cancel" not in str(c.get("official_label", "")).lower())]
    run.check("consistency", not bad_cancel, "high", "verification-cancel", "flight-verifications", f"{len(bad_cancel)} cancellation claims have no official source or cancellation label")
    bad_unverified = [c for c in vchecks if c.get("official_status") == "unverified" and c.get("official_source_url")]
    run.check("consistency", not bad_unverified, "medium", "verification-unverified", "flight-verifications", f"{len(bad_unverified)} unverified checks still carry an official source")
    vstamp = parse_time(verifications.get("generated_utc"))
    vage = (now_utc() - vstamp).total_seconds() if vstamp else None
    run.check("consistency", vage is not None and vage <= STALE_SECONDS, "medium", "verification-stale", "flight-verifications", "the official check is older than one hour or has no timestamp")

    cameras = load_json("cameras.json", {})
    observations = load_json("camera-observations.json", {})
    camera_networks = cameras.get("networks", [])
    camera_total = cameras.get("total_cameras", 0)
    workforce = load_json("ai-workforce-report.json", {})
    brain = load_json("second-brain.json", {})
    report = {
        "generated_utc": now,
        "cameras": {
            "total": camera_total,
            "networks": len(camera_networks),
            "registry_generated_utc": cameras.get("generated_utc"),
            "observations_generated_utc": observations.get("generated_utc"),
        },
        "flight_verifications": {
            "generated_utc": verifications.get("generated_utc"),
            "counts": verifications.get("counts", {}),
        },
        "workforce": {
            "generated_utc": workforce.get("generated_utc"),
            "summary": workforce.get("summary", {}),
            "autonomy": workforce.get("autonomy", {}),
        },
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
