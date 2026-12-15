#!/usr/bin/env python3
"""Queue the data refreshes whose committed output is older than its budget.

The AI test loop calls this on every pass. It is deliberately small and
keyless: the only credential is the workflow token, and the only action is a
workflow dispatch. A refresh that is already queued or running is skipped so
the concurrency group cannot cancel its own work.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
API = "https://api.github.com"
TARGETS = (
    ("weather-refresh.yml", "data/weather/city-refresh.json", 600),
    ("hazards-refresh.yml", "data/hazard-live.json", 600),
    ("power-refresh.yml", "data/power/outages.json", 600),
    ("flood-refresh.yml", "data/flood-watch.json", 1200),
    ("globe-layers.yml", "data/globe/cities.json", 1200),
    ("camera-refresh.yml", "data/cameras.json", 21600),
)
ACTIVE = {"queued", "in_progress", "waiting", "requested", "pending"}


def api(method: str, path: str, token: str, body: dict | None = None):
    data = json.dumps(body).encode() if body is not None else None
    request = urllib.request.Request(
        API + path,
        data=data,
        method=method,
        headers={
            "Authorization": "Bearer " + token,
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "XieCast refresh dispatcher",
        },
    )
    with urllib.request.urlopen(request, timeout=30) as response:
        raw = response.read()
        return response.status, json.loads(raw) if raw else {}


def age_seconds(path: Path) -> float | None:
    try:
        payload = json.loads(path.read_text())
    except (OSError, ValueError):
        return None
    stamp = payload.get("generated_utc") or payload.get("updated_utc")
    if not stamp:
        return None
    try:
        when = datetime.fromisoformat(str(stamp).replace("Z", "+00:00"))
    except ValueError:
        return None
    return (datetime.now(timezone.utc) - when).total_seconds()


def busy(repo: str, workflow: str, token: str) -> bool:
    try:
        _, payload = api("GET", f"/repos/{repo}/actions/workflows/{workflow}/runs?per_page=10", token)
    except Exception as exc:
        print(f"{workflow}: could not read runs: {exc}")
        return True
    return any(run.get("status") in ACTIVE for run in payload.get("workflow_runs", []))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()

    token = os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN")
    repo = os.environ.get("GITHUB_REPOSITORY")
    if not token or not repo:
        print("No GH_TOKEN or GITHUB_REPOSITORY; nothing queued")
        return 0

    queued = 0
    for workflow, relative, budget in TARGETS:
        path = ROOT / relative
        age = age_seconds(path)
        if not args.force and age is not None and age <= budget:
            print(f"{workflow}: fresh ({age / 60:.1f} min)")
            continue
        if not args.force and busy(repo, workflow, token):
            print(f"{workflow}: already queued or running")
            continue
        if args.dry_run:
            print(f"{workflow}: would queue (age {age / 60:.1f} min)" if age is not None else f"{workflow}: would queue (no timestamp)")
            queued += 1
            continue
        try:
            status, _ = api("POST", f"/repos/{repo}/actions/workflows/{workflow}/dispatches", token, {"ref": "main"})
        except urllib.error.HTTPError as exc:
            print(f"{workflow}: dispatch HTTP {exc.code}")
            continue
        if status == 204:
            print(f"{workflow}: queued (age {age / 60:.1f} min)" if age is not None else f"{workflow}: queued")
            queued += 1
        else:
            print(f"{workflow}: dispatch HTTP {status}")
    print(f"queued {queued} refresh workflow(s)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
