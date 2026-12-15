#!/usr/bin/env python3
"""Run the supervised AI workforce, one workload list per XIE concept.

The agents are a shared pool. Each concept has its own workloads and each
workload has an owner. Use --assign to switch an agent to another workload.
This is tier 1: read and report. The supervisor approves a deploy or a
passenger alert until tier 3 is proven.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
CONCEPTS = DATA / "ai-concepts.json"
WORKFORCE = DATA / "ai-workforce.json"
OUT = DATA / "ai-workforce-report.json"
STALE = 3600


def now() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc)


def iso(value: dt.datetime) -> str:
    return value.replace(microsecond=0).isoformat().replace("+00:00", "Z")


def load(name: str, default):
    try:
        return json.loads((DATA / name).read_text())
    except (OSError, ValueError):
        return default


def stamp(value):
    try:
        return dt.datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except (TypeError, ValueError):
        return None


def age(value):
    when = stamp(value)
    return (now() - when).total_seconds() if when else None


def check(issues, ok, severity, message):
    if not ok:
        issues.append({"severity": severity, "message": message})
    return 1 if ok else 0


def camera_checks():
    issues = []
    checks = 0
    registry = load("cameras.json", {})
    observations = load("camera-observations.json", {})
    networks = registry.get("networks", [])
    total = registry.get("total_cameras", 0)
    checks += check(issues, (ROOT / "cameras.html").exists(), "high", "cameras.html is missing")
    checks += check(issues, (ROOT / "cameras.js").exists(), "high", "cameras.js is missing")
    checks += check(issues, total > 0, "high", "the camera registry has no cameras")
    checks += check(issues, total == sum(n.get("count", 0) for n in networks), "medium", "network counts do not add up")
    checks += check(issues, total == sum(len(n.get("cameras", [])) for n in networks), "medium", "camera lists do not add up")
    checks += check(issues, all(str(n.get("terms", "")).startswith("https://") for n in networks), "medium", "a camera network has no https terms link")
    checks += check(issues, all(n.get("count", 0) == len(n.get("cameras", [])) for n in networks), "medium", "a network count does not match its list")
    bad = [c for n in networks for c in n.get("cameras", []) if not str(c.get("image_url", "")).startswith("https://") or "example.com" in str(c.get("image_url", "")) or "placeholder" in str(c.get("image_url", "")).lower()]
    checks += check(issues, not bad, "high", f"{len(bad)} cameras have no real https image URL")
    checks += check(issues, observations.get("registry_total") == total, "high", "camera observations do not cover the current registry")
    checks += check(issues, observations.get("sampled", 0) > 0 and len(observations.get("cameras", [])) > 0, "medium", "camera observations have no sample")
    checks += check(issues, age(observations.get("generated_utc")) is not None and age(observations.get("generated_utc")) <= 21600, "medium", "camera observations are older than six hours")
    return checks, issues


def flight_reader_checks():
    issues = []
    checks = 0
    alerts = load("flight-alerts.json", {})
    verifications = load("flight-verifications.json", {})
    for page in ("xieflight-uk-hd.html", "flight-alerts.html", "flight-airports.html", "flight-verifications.js"):
        checks += check(issues, (ROOT / page).exists(), "high", f"{page} is missing")
    checks += check(issues, age(alerts.get("generated_utc")) is not None and age(alerts.get("generated_utc")) <= STALE, "medium", "flight alerts are older than one hour")
    checks += check(issues, verifications.get("counts", {}).get("alerts") == len(alerts.get("alerts", [])), "high", "the official check does not cover every alert")
    page_text = (ROOT / "flight-alerts.html").read_text(errors="replace")
    checks += check(issues, "Current evidence and official check" in page_text, "medium", "the alert page has no official-check section")
    return checks, issues


def flight_consistency_checks():
    issues = []
    checks = 0
    alerts = load("flight-alerts.json", {})
    verifications = load("flight-verifications.json", {})
    summary = load("airport-status-summary.json", {})
    items = verifications.get("checks", [])
    alert_ids = {a.get("id") for a in alerts.get("alerts", [])}
    checks += check(issues, verifications.get("counts", {}).get("alerts") == len(alerts.get("alerts", [])), "high", "verification count does not match the alert count")
    checks += check(issues, {c.get("alert_id") for c in items} == alert_ids, "medium", "verification IDs do not match the alert IDs")
    allowed = {"official_cancelled", "official_delayed", "official_on_time", "unverified"}
    checks += check(issues, all(c.get("official_status") in allowed for c in items), "high", "a verification has an unknown status")
    bad_cancel = [c for c in items if c.get("official_status") == "official_cancelled" and (not c.get("official_source_url") or "cancel" not in str(c.get("official_label", "")).lower())]
    checks += check(issues, not bad_cancel, "high", f"{len(bad_cancel)} cancellation claims lack an official source or label")
    bad_unverified = [c for c in items if c.get("official_status") == "unverified" and c.get("official_source_url")]
    checks += check(issues, not bad_unverified, "medium", f"{len(bad_unverified)} unverified alerts still carry an official source")
    checks += check(issues, age(verifications.get("generated_utc")) is not None and age(verifications.get("generated_utc")) <= STALE, "medium", "official check is older than one hour")
    checks += check(issues, summary.get("counts", {}).get("flights", 0) > 0, "high", "official board summary has no flights")
    return checks, issues


def memory_checks():
    issues = []
    checks = 0
    brain = load("second-brain.json", {})
    brief = ROOT / "data" / "second-brain-brief.md"
    checks += check(issues, bool(brain.get("facts")), "high", "the second brain has no facts")
    checks += check(issues, brief.exists() and len(brief.read_text(errors="replace")) > 300, "high", "the second-brain brief is missing or empty")
    checks += check(issues, age(brain.get("generated_utc")) is not None and age(brain.get("generated_utc")) <= STALE, "medium", "the second brain is older than one hour")
    checks += check(issues, len(brain.get("journal", [])) > 0, "medium", "the journal is empty")
    return checks, issues


CHECKS = {
    "camera": camera_checks,
    "flight_reader": flight_reader_checks,
    "flight_consistency": flight_consistency_checks,
    "memory": memory_checks,
}


def find_workload(concepts, target):
    concept_id, _, workload_id = target.partition("/")
    for concept in concepts.get("concepts", []):
        if concept.get("id") != concept_id:
            continue
        for workload in concept.get("workloads", []):
            if workload.get("id") == workload_id:
                return concept, workload
    return None, None


def print_list(concepts, workforce):
    agents = {a["id"]: a["name"] for a in workforce.get("agents", [])}
    for concept in concepts.get("concepts", []):
        print(f"{concept['name']} [{concept.get('status')}]")
        for workload in concept.get("workloads", []):
            owner = agents.get(workload.get("assigned_to"), "unassigned")
            print(f"  {workload['id']:20} {workload.get('status'):8} {owner:20} {workload.get('name')}")


def assign(concepts, agent_id, target):
    concept, workload = find_workload(concepts, target)
    if workload is None:
        raise SystemExit(f"workload not found: {target}")
    workload["assigned_to"] = agent_id
    concepts["updated_utc"] = iso(now())
    CONCEPTS.write_text(json.dumps(concepts, indent=2) + "\n")
    print(f"assigned {target} to {agent_id}")


def auto_assign(concepts, workforce):
    agents = workforce.get("agents", [])
    load_by_agent = {a["id"]: 0 for a in agents}
    for concept in concepts.get("concepts", []):
        for workload in concept.get("workloads", []):
            if workload.get("assigned_to"):
                load_by_agent[workload["assigned_to"]] = load_by_agent.get(workload["assigned_to"], 0) + 1
    for concept in concepts.get("concepts", []):
        if concept.get("status") != "active":
            continue
        for workload in concept.get("workloads", []):
            if workload.get("status") != "active" or workload.get("assigned_to"):
                continue
            skill = workload.get("check")
            candidates = [a for a in agents if skill in a.get("skills", []) or (skill == "flight_reader" and "flight" in a.get("skills", [])) or (skill == "flight_consistency" and "consistency" in a.get("skills", []))]
            if not candidates:
                continue
            chosen = min(candidates, key=lambda a: (load_by_agent.get(a["id"], 0), a["id"]))
            workload["assigned_to"] = chosen["id"]
            load_by_agent[chosen["id"]] = load_by_agent.get(chosen["id"], 0) + 1
    concepts["updated_utc"] = iso(now())
    CONCEPTS.write_text(json.dumps(concepts, indent=2) + "\n")


def run(concepts, workforce, only_concept=None):
    agents = {a["id"]: a for a in workforce.get("agents", [])}
    report_concepts = []
    total_checks = total_failed = 0
    active_workloads = assigned = passing = failing = 0
    for concept in concepts.get("concepts", []):
        if only_concept and concept.get("id") != only_concept:
            continue
        rows = []
        for workload in concept.get("workloads", []):
            result = {"id": workload["id"], "name": workload.get("name"), "status": workload.get("status"), "assigned_to": workload.get("assigned_to"), "checks": 0, "failed": 0, "issues": []}
            if workload.get("status") == "active":
                active_workloads += 1
                if workload.get("assigned_to"):
                    assigned += 1
            if concept.get("status") == "active" and workload.get("status") == "active" and workload.get("assigned_to"):
                fn = CHECKS.get(workload.get("check"))
                if fn:
                    checks, issues = fn()
                    result.update({"checks": checks, "failed": len(issues), "issues": issues, "status": "pass" if not issues else "fail"})
                    total_checks += checks
                    total_failed += len(issues)
                    passing += 1 if not issues else 0
                    failing += 1 if issues else 0
            rows.append(result)
        report_concepts.append({"id": concept["id"], "name": concept["name"], "status": concept.get("status"), "description": concept.get("description"), "workloads": rows})
    by_key = {f"{c['id']}/{w['id']}": w for c in report_concepts for w in c.get("workloads", [])}
    report_agents = []
    for agent in workforce.get("agents", []):
        owned = [f"{c['id']}/{w['id']}" for c in concepts.get("concepts", []) for w in c.get("workloads", []) if w.get("assigned_to") == agent["id"]]
        owned_rows = [by_key[k] for k in owned if k in by_key]
        failed = sum(w.get("failed", 0) for w in owned_rows)
        active = [w for w in owned_rows if w.get("status") in ("pass", "fail")]
        report_agents.append({
            "id": agent["id"],
            "name": agent["name"],
            "skills": agent.get("skills", []),
            "preferred": agent.get("preferred"),
            "tier": workforce.get("autonomy", {}).get("current_tier", 1),
            "assigned": owned,
            "load": len(owned),
            "checks": sum(w.get("checks", 0) for w in owned_rows),
            "failed": failed,
            "status": "fail" if failed else ("pass" if active else "idle"),
        })
    payload = {
        "generated_utc": iso(now()),
        "mode": workforce.get("mode", "supervised"),
        "supervisor": workforce.get("supervisor"),
        "rule": workforce.get("rule"),
        "autonomy": {
            "current_tier": workforce.get("autonomy", {}).get("current_tier", 1),
            "target_tier": workforce.get("autonomy", {}).get("target_tier", 3),
            "target_reliability": workforce.get("autonomy", {}).get("target_reliability", 0.999),
            "tier_3_ready": False,
            "reason": "Tier 1 now. Tier 3 needs a long clean run, a rollback path and a supervisor gate for passenger alerts.",
        },
        "summary": {
            "agents": len(agents),
            "concepts": len(report_concepts),
            "active_concepts": sum(1 for c in report_concepts if c["status"] == "active"),
            "active_workloads": active_workloads,
            "assigned": assigned,
            "passing": passing,
            "failing": failing,
            "checks": total_checks,
            "failed": total_failed,
        },
        "concepts": report_concepts,
        "agents": report_agents,
    }
    OUT.write_text(json.dumps(payload, indent=2) + "\n")
    print(f"wrote {OUT.relative_to(ROOT)}: {passing}/{active_workloads} active workloads passing, {total_failed} issues")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--list", action="store_true", help="show concepts, workloads and owners")
    parser.add_argument("--assign", nargs=2, metavar=("AGENT", "CONCEPT/WORKLOAD"), help="switch an agent to another workload")
    parser.add_argument("--auto", action="store_true", help="assign active unowned workloads to the least-loaded agent")
    parser.add_argument("--concept", help="run one concept only")
    args = parser.parse_args()

    concepts = json.loads(CONCEPTS.read_text())
    workforce = json.loads(WORKFORCE.read_text())
    if args.list:
        print_list(concepts, workforce)
        return 0
    if args.assign:
        assign(concepts, args.assign[0], args.assign[1])
        return 0
    if args.auto:
        auto_assign(concepts, workforce)
        print_list(concepts, workforce)
        return 0
    return run(concepts, workforce, args.concept)


if __name__ == "__main__":
    raise SystemExit(main())
