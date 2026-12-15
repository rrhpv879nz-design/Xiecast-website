#!/usr/bin/env python3
"""Build and query the XieCast second brain.

The second brain is a searchable index of the repository: product facts, pages,
data sources, tools, notes and lessons from the AI test team. It is generated,
so it cannot drift away from the files it reads.

    python3 scripts/build_second_brain.py
    python3 scripts/build_second_brain.py --query "airport"
"""
from __future__ import annotations

import argparse
import hashlib
import html
import json
import re
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
OUT = DATA / "second-brain.json"
BRIEF = DATA / "second-brain-brief.md"
JOURNAL = DATA / "second-brain-journal.json"

BRAND = [
    ("XIE", "The parent brand. Evidence-first data products, not hype."),
    ("XieCast", "The public website and data layer: weather, flight, hazards, crypto, NFTs and pedigrees."),
    ("XieFlight", "Flight disruption alerts that try to warn a passenger before the airport or airline app. Official status confirms a cancellation."),
    ("XieScan", "A wallet and transaction reader across chains, with no account and no middleman."),
    ("XieSea", "A multi-chain NFT reader that reads the chains directly, with no key and no marketplace gatekeeper."),
    ("XIE AI layer", "Five voting workers, one tier-2 manager and one separate red team. The manager proposes; a human approves the send until tier 3 is proven."),
    ("Deception and security", "Deception hardening and decoy cells. The owner's target is 100 decoy cells."),
    ("Second brain", "Shared memory for the owner and the AI team: facts, pages, sources, lessons and the owner's journal."),
]

TEAM = [
    {"name": "Flight Evidence", "status": "active", "role": "worker", "job": "Reads the XieFlight pages, alert list and aircraft evidence."},
    {"name": "Official Board", "status": "active", "role": "worker", "job": "Matches every possible disruption to the official airport board."},
    {"name": "Timeline", "status": "active", "role": "worker", "job": "Compares our first-seen time with the official first-seen time."},
    {"name": "Camera Watch", "status": "active", "role": "worker", "job": "Owns the camera registry, observations, terms and honest limits."},
    {"name": "Memory Keeper", "status": "active", "role": "worker", "job": "Keeps the brief, journal and lessons current."},
    {"name": "Manager", "status": "active", "role": "manager", "job": "Runs the process at tier 2, collects the five votes and proposes a decision. Does not vote or send alone."},
    {"name": "Red Team", "status": "active", "role": "red_team", "job": "Challenges the result before the manager decides. Does not vote."},
]

CURATED_FACTS = [
    ("Product", "XieFlight warns passengers about flight disruption before the airport or airline app updates."),
    ("Product", "The honest promise is faster evidence, clearly labelled, with an official check before a cancellation claim."),
    ("Evidence", "ADS-B can show a return to stand or a diversion. It cannot prove an airline cancellation."),
    ("Evidence", "Official airport and airline status must confirm a cancellation before it is sent as a cancellation."),
    ("Model", "The later-day delay forecast is a transparent score, not a promise. It uses airline, airport, route, time and live aircraft state."),
    ("Airports", "Twelve official departure boards are connected: Heathrow, Gatwick, Luton, Dublin, Southampton, Aberdeen, Manchester, Stansted, East Midlands, Bristol, Liverpool and Shannon."),
    ("Airports", "The Manchester, Stansted and East Midlands boards use the MAG GraphQL endpoint, not a guessed HTML path."),
    ("Airports", "Bristol is a server-rendered HTML table. Liverpool and Shannon use the KMP live-flights JSON API."),
    ("Sky", "The airport view groups the official board with inbound and outbound ADS-B traffic and aircraft transmitting on the ground."),
    ("Sky", "Ground counts only include aircraft transmitting a ground position within 10 nautical miles of the airport."),
    ("Tests", "The AI test team has three deterministic lanes: Reader, Consistency and Learner."),
    ("Tests", "The Learner compares each run with the previous run and records new, known and fixed issues."),
    ("Tests", "A green test run means the checks passed, not that the product is perfect."),
    ("XieFlight", "Every possible ADS-B disruption is checked against the connected official airport board before it is shown as a delay or cancellation."),
    ("XieFlight", "An unverified ADS-B alert stays unverified. The official check names the airport, the board status and the source URL."),
    ("Second brain", "The second brain is generated from the repository, the flight data and the AI test memory."),
    ("Second brain", "The second brain is a map, not a source of truth. The source file is always named next to the fact."),
]


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def iso(value: datetime) -> str:
    return value.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def digest(value: str) -> str:
    return hashlib.sha1(value.encode("utf-8")).hexdigest()[:10]


def clean(value: str, limit: int = 1200) -> str:
    value = re.sub(r"<script.*?</script>", " ", value, flags=re.S | re.I)
    value = re.sub(r"<style.*?</style>", " ", value, flags=re.S | re.I)
    value = re.sub(r"<[^>]+>", " ", value)
    value = html.unescape(value)
    value = re.sub(r"[ \t]+", " ", value)
    value = re.sub(r"\n{3,}", "\n\n", value).strip()
    return value[:limit]


def load(name, default):
    try:
        return json.loads((DATA / name).read_text())
    except (OSError, ValueError):
        return default


def pages():
    out = []
    for path in sorted(ROOT.glob("*.html")):
        text = path.read_text(errors="replace")
        title = re.search(r"<title>(.*?)</title>", text, re.S | re.I)
        description = re.search(r'<meta[^>]+name="description"[^>]+content="([^"]*)"', text, re.I)
        body = re.sub(r"<script.*?</script>", " ", text, flags=re.S | re.I)
        body = re.sub(r"<style.*?</style>", " ", body, flags=re.S | re.I)
        paragraph = re.search(r"<p[^>]*>(.*?)</p>", body, re.S | re.I)
        data_files = sorted(set(re.findall(r'["\'](data/[A-Za-z0-9_./-]+\.json)', text)))
        out.append({
            "id": "page:" + digest(path.name),
            "title": clean(title.group(1), 160) if title else path.stem,
            "path": path.name,
            "purpose": clean(description.group(1), 400) if description else (clean(paragraph.group(1), 300) if paragraph else ""),
            "data": data_files,
        })
    return out


def docs():
    out = []
    for path in sorted(list(ROOT.glob("*.md")) + list((ROOT / "docs").glob("*.md"))):
        text = path.read_text(errors="replace")
        sections = re.split(r"(?m)^##\s+", text)
        for index, section in enumerate(sections):
            lines = section.splitlines()
            if not lines:
                continue
            title = lines[0].strip() if index else path.stem.replace("-", " ").title()
            body = clean("\n".join(lines[1:]) if index else section, 900)
            if not body:
                continue
            out.append({
                "id": "note:" + digest(f"{path}:{title}:{index}"),
                "title": title,
                "source": str(path.relative_to(ROOT)),
                "text": body,
                "tags": [part for part in re.split(r"[-_/ ]+", path.stem) if part],
            })
    return out


def sources():
    path = ROOT / "docs" / "AIRPORT_SOURCES.md"
    out = []
    if not path.exists():
        return out
    for line in path.read_text(errors="replace").splitlines():
        cells = [cell.strip().strip("`") for cell in line.strip().strip("|").split("|")]
        if len(cells) < 4 or cells[0] in ("Airport", "---") or set(cells[0]) <= {"-"}:
            continue
        out.append({
            "id": "source:" + digest(cells[0] + cells[1]),
            "name": cells[0],
            "code": cells[1],
            "url": cells[2],
            "method": cells[3],
            "source": "docs/AIRPORT_SOURCES.md",
        })
    return out


def tools():
    out = []
    for path in sorted((ROOT / "scripts").glob("*.py")):
        text = path.read_text(errors="replace")
        match = re.search(r'"""(.*?)"""', text, re.S)
        first = clean(match.group(1), 300).splitlines()[0] if match else ""
        out.append({
            "id": "tool:" + digest(path.name),
            "name": path.name,
            "purpose": first,
            "path": str(path.relative_to(ROOT)),
        })
    return out


def facts():
    out = []
    for topic, statement in CURATED_FACTS:
        out.append({
            "id": "fact:" + digest(topic + statement),
            "topic": topic,
            "statement": statement,
            "source": "scripts/build_second_brain.py (curated)",
        })

    status = load("airport-status.json", {})
    traffic = load("airport-traffic.json", {})
    eta = load("flight-eta-list.json", {})
    forecast = load("flight-forecast.json", {})
    verifications = load("flight-verifications.json", {})
    workforce = load("ai-workforce-report.json", {})
    report = load("ai-test-report.json", {})

    board = status.get("flights", [])
    counts = traffic.get("counts", {})
    if board:
        out.append({
            "id": "fact:board-count",
            "topic": "Data",
            "statement": f"The official board has {len(board)} departure rows across {len({r.get('airport') for r in board if r.get('airport')})} airports.",
            "source": "data/airport-status.json",
        })
    if counts:
        out.append({
            "id": "fact:traffic-count",
            "topic": "Data",
            "statement": f"The airport view has {counts.get('board_departures', 0)} board rows, {counts.get('airborne', 0)} airborne contacts and {counts.get('ground', 0)} aircraft on the ground.",
            "source": "data/airport-traffic.json",
        })
    if eta.get("counts"):
        out.append({
            "id": "fact:eta-count",
            "topic": "Data",
            "statement": f"The airborne list has {eta['counts'].get('airborne', 0)} contacts and {eta['counts'].get('with_eta', 0)} with an arrival estimate.",
            "source": "data/flight-eta-list.json",
        })
    if forecast.get("counts"):
        out.append({
            "id": "fact:forecast-count",
            "topic": "Data",
            "statement": f"The later-day forecast has {forecast['counts'].get('future', 0)} future departures, {forecast['counts'].get('high', 0)} high risk and {forecast['counts'].get('medium', 0)} medium risk.",
            "source": "data/flight-forecast.json",
        })
    if verifications.get("counts"):
        vc = verifications["counts"]
        out.append({
            "id": "fact:verification-count",
            "topic": "Data",
            "statement": f"The official check covers {vc.get('alerts', 0)} ADS-B alerts: {vc.get('official_cancelled', 0)} official cancellations, {vc.get('official_delayed', 0)} official delays and {vc.get('unverified', 0)} unverified.",
            "source": "data/flight-verifications.json",
        })
    if workforce.get("summary"):
        wc = workforce["summary"]
        out.append({
            "id": "fact:workforce-count",
            "topic": "AI team",
            "statement": f"The workforce has {wc.get('agents', 0)} agents across {wc.get('concepts', 0)} concepts; {wc.get('passing', 0)} of {wc.get('active_workloads', 0)} active workloads pass. The schedule has {wc.get('schedule_jobs', 0)} jobs and the team picked up {wc.get('picked_up', 0)} after finishing an earlier job. Manager model: {wc.get('ai_manager', 'unknown')}; red-team model: {wc.get('ai_red_team', 'unknown')}.",
            "source": "data/ai-workforce-report.json",
        })
    local_models = load("local-models.json", {})
    if local_models.get("models"):
        names = " and ".join(f"{m.get('name')} ({m.get('bytes', 0) / 1073741824:.2f} GiB, {m.get('role')})" for m in local_models["models"])
        out.append({
            "id": "fact:local-models",
            "topic": "AI team",
            "statement": f"The local weights are {names}. Total {local_models.get('total_gib', 0)} GiB. Download status: {local_models.get('download', {}).get('status', 'unknown')}. The 14B manager is not downloaded because this host has no GPU.",
            "source": "data/local-models.json",
        })
    if report.get("summary"):
        s = report["summary"]
        out.append({
            "id": "fact:test-count",
            "topic": "Tests",
            "statement": f"The last AI test run passed {s.get('passed', 0)} of {s.get('checks', 0)} checks with {s.get('failed', 0)} open issues.",
            "source": "data/ai-test-report.json",
        })
    return out


def journal():
    try:
        payload = json.loads(JOURNAL.read_text())
    except (OSError, ValueError):
        return []
    out = []
    for entry in payload.get("entries", []):
        out.append({
            "id": entry.get("id") or "journal:" + digest(str(entry)),
            "date": entry.get("date"),
            "title": entry.get("title") or "Journal entry",
            "text": entry.get("text") or "",
            "tags": entry.get("tags") or [],
            "source": entry.get("source") or "data/second-brain-journal.json",
        })
    return out


def lessons():
    memory = load("ai-test-memory.json", {})
    out = []
    for issue_id, issue in memory.get("issues", {}).items():
        out.append({
            "id": "lesson:" + issue_id,
            "title": issue.get("message") or issue_id,
            "status": "open",
            "severity": issue.get("severity"),
            "lane": issue.get("lane"),
            "area": issue.get("area"),
            "first_seen": issue.get("first_seen"),
            "last_seen": issue.get("last_seen"),
            "seen_count": issue.get("seen_count", 1),
            "source": "data/ai-test-memory.json",
        })
    for issue in memory.get("resolved", []):
        out.append({
            "id": "lesson:" + issue.get("id", digest(str(issue))),
            "title": issue.get("message") or issue.get("id"),
            "status": "fixed",
            "severity": issue.get("severity"),
            "lane": issue.get("lane"),
            "area": issue.get("area"),
            "source": "data/ai-test-memory.json",
        })
    return out


def build():
    facts_list = facts()
    pages_list = pages()
    docs_list = docs()
    sources_list = sources()
    tools_list = tools()
    lessons_list = lessons()
    journal_list = journal()
    payload = {
        "generated_utc": iso(now_utc()),
        "note": "Generated second brain. Every entry names the file it came from. Use it to find the source, not to replace the source.",
        "counts": {
            "brand": len(BRAND),
            "facts": len(facts_list),
            "pages": len(pages_list),
            "notes": len(docs_list),
            "sources": len(sources_list),
            "tools": len(tools_list),
            "lessons": len(lessons_list),
            "journal": len(journal_list),
            "team": len(TEAM),
        },
        "brand": [{"name": name, "meaning": meaning} for name, meaning in BRAND],
        "facts": facts_list,
        "pages": pages_list,
        "notes": docs_list,
        "sources": sources_list,
        "tools": tools_list,
        "lessons": lessons_list,
        "journal": journal_list,
        "team": TEAM,
    }
    OUT.write_text(json.dumps(payload, indent=2, sort_keys=True) + "\n")
    write_brief(payload)
    print(f"wrote {OUT.relative_to(ROOT)}: {len(facts_list)} facts, {len(pages_list)} pages, {len(docs_list)} notes, {len(sources_list)} sources, {len(lessons_list)} lessons")


def write_brief(payload):
    active = [a for a in payload.get("team", []) if a.get("status") == "active"]
    planned = [a for a in payload.get("team", []) if a.get("status") != "active"]
    lines = [
        "# XIE second-brain brief",
        "",
        f"Generated: {payload.get('generated_utc')}",
        "",
        "Read this before changing the site. It is the compact memory for the owner and the AI team. The full searchable brain is `data/second-brain.json`; the owner's notes are `data/second-brain-journal.json`.",
        "",
        "## The plan",
        "- XieCast is the public, evidence-first data site.",
        "- XieFlight is the flight-disruption alert product: warn earlier, label the evidence, and let official status confirm a cancellation.",
        "- XieScan and XieSea read wallets and NFTs directly from public chains.",
        "- The XIE AI layer has five voting workers, one manager and one red team. The manager and red team do not vote.",
        "- Deception and security hardening is a first-class product area. The owner's target is 100 decoy cells.",
        "- The second brain is the shared memory. It is not optional and it is not a replacement for the source file.",
        "",
        "## Brand and concepts",
    ]
    for name, meaning in BRAND:
        lines.append(f"- **{name}**: {meaning}")
    lines += [
        "",
        "## Test team",
        "- Active: " + ", ".join(a["name"] for a in active) + ".",
        ("- Planned: " + ", ".join(a["name"] for a in planned) + ".") if planned else "- No planned agents. The seven active roles are the team.",
        "- Do not claim a planned agent is running.",
        "- Supervisor: the human owner plus the assistant. The manager runs at tier 2: it can coordinate and propose, but a human approves a deploy or a passenger alert.",
        "- Voting: five workers. 5-0 is strong, 4-1 is review, 3-2 or split is escalate, an official contradiction blocks. The red team challenges but does not vote.",
        "- Autonomy: tier 2 now (coordinate and propose). Tier 3 is fix and deploy inside guardrails at a 99.9% reliability target. Do not claim tier 3 early.",
        "- Manager model: strongest deterministic reasoning model, temperature 0, structured JSON and tool use. It runs the schedule and proposes; it does not vote.",
        "- Red-team model: a different model family from the workers and manager, independent context, higher temperature, no access to the manager's conclusion before it forms its own. It challenges; it does not vote.",
        "",
        "## Workloads by concept",
    ]
    concepts = load("ai-concepts.json", {}).get("concepts", [])
    for concept in concepts:
        active_work = [w for w in concept.get("workloads", []) if w.get("status") == "active"]
        if active_work:
            owners = ", ".join(f"{w['id']} → {w.get('assigned_to') or 'unassigned'}" for w in active_work)
            lines.append(f"- **{concept['name']}** ({concept.get('status')}): {owners}.")
        else:
            lines.append(f"- **{concept['name']}** ({concept.get('status')}): no active workload yet.")
    lines += [
        "",
        "## Schedule",
    ]
    schedule = load("ai-schedule.json", {})
    for job in sorted(schedule.get("jobs", []), key=lambda j: j.get("order", 0)):
        lines.append(f"- {job.get('order')}. `{job.get('id')}` → {job.get('concept')}/{job.get('workload')} ({job.get('check')}).")
    lines += [
        "",
        "The scheduler runs the list in order. After each job it looks at the next pending job and runs it. A job with check `none` waits for a human.",
        "",
        "## Today's journal",
    ]
    for entry in payload.get("journal", []):
        lines.append(f"- **{entry.get('title')}** ({entry.get('date')}): {entry.get('text')}")
    lines += [
        "",
        "## Open items",
    ]
    for entry in payload.get("journal", []):
        if "open-items" in (entry.get("tags") or []):
            lines.append(f"- {entry.get('text')}")
    lines += [
        "",
        "## Where to look",
        "- `AGENTS.md` — repository rules and working notes.",
        "- `second-brain.html` — human search page.",
        "- `ai-tests.html` — current test lanes and lessons.",
        "- `data/second-brain.json` — generated facts, pages, sources, tools, lessons and team.",
        "- `data/second-brain-journal.json` — owner context; edit this when the plan changes.",
        "",
    ]
    BRIEF.write_text("\n".join(lines))


def search(query):
    try:
        payload = json.loads(OUT.read_text())
    except (OSError, ValueError):
        build()
        payload = json.loads(OUT.read_text())
    needle = query.lower()
    hits = []
    for section in ("brand", "facts", "pages", "notes", "sources", "tools", "lessons", "journal"):
        for item in payload.get(section, []):
            haystack = " ".join(str(v) for v in item.values()).lower()
            if needle in haystack:
                hits.append((section, item))
    for section, item in hits[:40]:
        title = item.get("title") or item.get("name") or item.get("statement") or item.get("id")
        detail = item.get("statement") or item.get("purpose") or item.get("text") or item.get("url") or item.get("title")
        print(f"[{section}] {title}\n  {str(detail)[:260]}\n  source: {item.get('source') or item.get('path') or ''}\n")
    print(f"{len(hits)} matches")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--query", "-q", help="search the second brain instead of rebuilding it")
    parser.add_argument("--brief", action="store_true", help="print the compact memory brief")
    args = parser.parse_args()
    if args.brief:
        if not BRIEF.exists():
            build()
        print(BRIEF.read_text())
    elif args.query:
        search(args.query)
    else:
        build()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
