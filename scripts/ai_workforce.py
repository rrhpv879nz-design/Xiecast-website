#!/usr/bin/env python3
"""Run the three supervised agents: one on cameras, two on XieFlight.

This is the control plane, not a claim of autonomy. It reads the same data the
pages read, assigns each check to one owner, and writes a small report. Tier 3
is the target; the supervisor still approves a deploy or a passenger alert.
"""
from __future__ import annotations

import datetime as dt
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
CONFIG = DATA / "ai-workforce.json"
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


def camera_agent():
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


def flight_reader_agent():
    issues = []
    checks = 0
    alerts = load("flight-alerts.json", {})
    verifications = load("flight-verifications.json", {})
    pages = ["xieflight-uk-hd.html", "flight-alerts.html", "flight-airports.html", "flight-verifications.js"]
    for page in pages:
        checks += check(issues, (ROOT / page).exists(), "high", f"{page} is missing")
    checks += check(issues, (DATA / "flight-alerts.json").exists(), "high", "flight-alerts.json is missing")
    checks += check(issues, age(alerts.get("generated_utc")) is not None and age(alerts.get("generated_utc")) <= STALE, "medium", "flight alerts are older than one hour")
    checks += check(issues, verifications.get("counts", {}).get("alerts") == len(alerts.get("alerts", [])), "high", "the official check does not cover every alert")
    page_text = (ROOT / "flight-alerts.html").read_text(errors="replace")
    checks += check(issues, "Current evidence and official check" in page_text, "medium", "the alert page has no official-check section")
    return checks, issues


def flight_consistency_agent():
    issues = []
    checks = 0
    alerts = load("flight-alerts.json", {})
    verifications = load("flight-verifications.json", {})
    summary = load("airport-status-summary.json", {})
    checks_list = verifications.get("checks", [])
    alert_ids = {a.get("id") for a in alerts.get("alerts", [])}
    checks += check(issues, verifications.get("counts", {}).get("alerts") == len(alerts.get("alerts", [])), "high", "verification count does not match the alert count")
    checks += check(issues, {c.get("alert_id") for c in checks_list} == alert_ids, "medium", "verification IDs do not match the alert IDs")
    allowed = {"official_cancelled", "official_delayed", "official_on_time", "unverified"}
    checks += check(issues, all(c.get("official_status") in allowed for c in checks_list), "high", "a verification has an unknown status")
    bad_cancel = [c for c in checks_list if c.get("official_status") == "official_cancelled" and (not c.get("official_source_url") or "cancel" not in str(c.get("official_label", "")).lower())]
    checks += check(issues, not bad_cancel, "high", f"{len(bad_cancel)} cancellation claims lack an official source or label")
    bad_unverified = [c for c in checks_list if c.get("official_status") == "unverified" and c.get("official_source_url")]
    checks += check(issues, not bad_unverified, "medium", f"{len(bad_unverified)} unverified alerts still carry an official source")
    checks += check(issues, age(verifications.get("generated_utc")) is not None and age(verifications.get("generated_utc")) <= STALE, "medium", "official check is older than one hour")
    checks += check(issues, summary.get("counts", {}).get("flights", 0) > 0, "high", "official board summary has no flights")
    return checks, issues


def main() -> int:
    config = json.loads(CONFIG.read_text())
    results = {}
    for agent in config.get("agents", []):
        scope = agent.get("scope")
        if scope == "cameras":
            checks, issues = camera_agent()
        elif scope == "xieflight-reader":
            checks, issues = flight_reader_agent()
        elif scope == "xieflight-consistency":
            checks, issues = flight_consistency_agent()
        else:
            checks, issues = 0, [{"severity": "high", "message": "unknown scope " + str(scope)}]
        results[agent["id"]] = {
            "id": agent["id"],
            "name": agent["name"],
            "scope": scope,
            "tier": agent.get("tier", 1),
            "status": "pass" if not issues else "fail",
            "checks": checks,
            "failed": len(issues),
            "issues": issues,
        }

    all_issues = [i for r in results.values() for i in r["issues"]]
    payload = {
        "generated_utc": iso(now()),
        "mode": config.get("mode", "supervised"),
        "supervisor": config.get("supervisor"),
        "rule": config.get("rule"),
        "autonomy": {
            "current_tier": config.get("autonomy", {}).get("current_tier", 1),
            "target_tier": config.get("autonomy", {}).get("target_tier", 3),
            "target_reliability": config.get("autonomy", {}).get("target_reliability", 0.999),
            "tier_3_ready": False,
            "reason": "Tier 1 now. Tier 3 needs a long clean run, a rollback path and a supervisor gate for passenger alerts.",
        },
        "summary": {
            "agents": len(results),
            "passing": sum(1 for r in results.values() if r["status"] == "pass"),
            "failing": sum(1 for r in results.values() if r["status"] == "fail"),
            "checks": sum(r["checks"] for r in results.values()),
            "failed": len(all_issues),
        },
        "agents": list(results.values()),
    }
    OUT.write_text(json.dumps(payload, indent=2) + "\n")
    print(f"wrote {OUT.relative_to(ROOT)}: {payload['summary']['passing']}/{payload['summary']['agents']} agents passing, {payload['summary']['failed']} issues")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
