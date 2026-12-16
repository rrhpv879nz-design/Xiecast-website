#!/usr/bin/env python3
"""Run the supervised AI workforce, one workload list per XIE concept.

The agents are a shared pool. Each concept has its own workloads and each
workload has an owner. Use --assign to switch an agent to another workload.
The manager runs at tier 2: it coordinates and proposes. The supervisor
approves a deploy or a passenger alert until tier 3 is proven.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
from pathlib import Path

from ai_model_client import call_model, is_configured
from local_model_runtime import LocalServer

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
CONCEPTS = DATA / "ai-concepts.json"
WORKFORCE = DATA / "ai-workforce.json"
SCHEDULE = DATA / "ai-schedule.json"
OUT = DATA / "ai-workforce-report.json"
HISTORY = DATA / "ai-workforce-history.json"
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



def flight_timeline_checks():
    issues = []
    checks = 0
    comp = load("flight-time-comparison.json", {})
    summary = comp.get("summary", {})
    samples = comp.get("samples", [])
    checks += check(issues, bool(samples), "high", "the first-seen comparison has no samples")
    checks += check(issues, summary.get("official_delayed_or_cancelled", 0) > 0, "high", "the first-seen comparison has no official delayed or cancelled flight")
    checks += check(issues, len(samples) >= summary.get("official_delayed_or_cancelled", 0), "medium", "the first-seen comparison lost official samples")
    checks += check(issues, all(s.get("official_first_seen_utc") for s in samples), "high", "a timeline sample has no official first-seen time")
    checks += check(issues, all(s.get("official_status_class") in ("delayed", "cancelled", "on_time") for s in samples), "medium", "a timeline sample has an unknown official status class")
    checks += check(issues, all(s.get("adsb_lead_minutes") is None or isinstance(s.get("adsb_lead_minutes"), (int, float)) for s in samples), "medium", "a timeline sample has a non-numeric lead time")
    checks += check(issues, age(comp.get("generated_utc")) is not None and age(comp.get("generated_utc")) <= STALE, "medium", "the first-seen comparison is older than one hour")
    return checks, issues


def red_team_checks():
    """Challenge the result. These are challenges, not worker votes or failures."""
    issues = []
    checks = 0
    alerts = load("flight-alerts.json", {})
    verifications = load("flight-verifications.json", {})
    items = verifications.get("checks", [])
    counts = verifications.get("counts", {})
    unverified = [c for c in items if c.get("official_status") == "unverified"]
    checks += check(issues, not unverified, "challenge", f"{len(unverified)} alerts have no official match; do not publish them as confirmed")
    bad_source = [c for c in items if c.get("official_status") == "official_cancelled" and not c.get("official_source_url")]
    checks += check(issues, not bad_source, "challenge", f"{len(bad_source)} cancellation claims have no source URL")
    mismatch = [c for c in items if c.get("official_status") == "official_on_time" and c.get("adsb_kind")]
    checks += check(issues, not mismatch, "challenge", f"{len(mismatch)} ADS-B alerts conflict with an on-time official board")
    checks += check(issues, age(verifications.get("generated_utc")) is not None and age(verifications.get("generated_utc")) <= STALE, "challenge", "the official check is stale")
    checks += check(issues, verifications.get("counts", {}).get("alerts") == len(alerts.get("alerts", [])), "challenge", "the official check does not cover every alert")
    checks += check(issues, bool(verifications.get("note")), "challenge", "the official check has no honesty note")
    return checks, issues


def xiescan_checks():
    issues = []
    checks = 0
    page = ROOT / "xiescan.html"
    app = ROOT / "xiescan-app-v3.js"
    checks += check(issues, page.exists(), "high", "xiescan.html is missing")
    checks += check(issues, app.exists(), "high", "xiescan-app-v3.js is missing")
    text = page.read_text(errors="replace") if page.exists() else ""
    script = app.read_text(errors="replace") if app.exists() else ""
    checks += check(issues, "XieScan" in text, "medium", "the XieScan page has no title")
    checks += check(issues, "honest" in text.lower(), "medium", "the XieScan page has no honesty wording")
    checks += check(issues, "xiescan-app-v3.js" in text, "high", "the XieScan page does not load its app")
    checks += check(issues, "blockscout" in script.lower() or "rpc" in script.lower(), "medium", "the XieScan app has no chain reader")
    checks += check(issues, "guaranteed" not in text.lower(), "medium", "the XieScan page makes a guarantee")
    return checks, issues


def xiesea_checks():
    issues = []
    checks = 0
    page = ROOT / "xiesea.html"
    app = ROOT / "xiesea-app-v3.js"
    checks += check(issues, page.exists(), "high", "xiesea.html is missing")
    checks += check(issues, app.exists(), "high", "xiesea-app-v3.js is missing")
    text = page.read_text(errors="replace") if page.exists() else ""
    script = app.read_text(errors="replace") if app.exists() else ""
    checks += check(issues, "XieSea" in text, "medium", "the XieSea page has no title")
    checks += check(issues, "xiesea-app-v3.js" in text, "high", "the XieSea page does not load its app")
    chains = ("ethereum", "base", "optimism", "arbitrum", "polygon", "bsc")
    checks += check(issues, all(chain in script.lower() for chain in chains), "medium", "the XieSea app does not list all six chains")
    checks += check(issues, "honest" in text.lower() or "no middleman" in text.lower() or "limits" in text.lower(), "medium", "the XieSea page has no honesty wording")
    return checks, issues


def flood_sources_checks():
    issues = []
    checks = 0
    data = load("flood-watch.json", {})
    sources = data.get("sources", [])
    alerts = data.get("alerts", [])
    rivers = data.get("river_watch", [])
    checks += check(issues, bool(data.get("generated_utc")), "high", "flood-watch.json has no generated_utc")
    checks += check(issues, age(data.get("generated_utc")) is not None and age(data.get("generated_utc")) <= 7200, "high", "flood-watch.json is older than two hours")
    checks += check(issues, len(sources) >= 8, "high", "the flood source register has fewer than eight sources")
    required = {"us-nws", "ca-eccc", "gb-ea", "ie-met", "global-gdacs", "global-glofas"}
    checks += check(issues, required.issubset({s.get("id") for s in sources}), "high", "a required flood source is missing from the register")
    allowed = {"working", "manual", "blocked", "error"}
    checks += check(issues, all(s.get("status") in allowed for s in sources), "high", "a flood source has an unknown status")
    checks += check(issues, all(s.get("url", "").startswith("https://") for s in sources), "medium", "a flood source has no https link")
    checks += check(issues, all(s.get("checked_utc") for s in sources), "medium", "a flood source has no checked_utc")
    checks += check(issues, isinstance(alerts, list) and isinstance(rivers, list), "high", "flood-watch.json has no alert or river arrays")
    checks += check(issues, any(s.get("id") == "us-nws" and s.get("status") == "working" for s in sources), "high", "the US NWS flood source is not working")
    checks += check(issues, "not a claim" in str(data.get("note", "")).lower(), "medium", "the flood file does not say a blank list is not proof of no flood")
    return checks, issues


def hazards_checks():
    issues = []
    checks = 0
    page = ROOT / "hazards.html"
    script_path = ROOT / "hazards.js"
    checks += check(issues, page.exists(), "high", "hazards.html is missing")
    checks += check(issues, script_path.exists(), "high", "hazards.js is missing")
    text = page.read_text(errors="replace") if page.exists() else ""
    watch_path = ROOT / "hazards-watch.html"
    camera_path = ROOT / "hazards-cameras.html"
    watch_text = watch_path.read_text(errors="replace") if watch_path.exists() else ""
    script = script_path.read_text(errors="replace") if script_path.exists() else ""
    checks += check(issues, "does not issue warnings" in text or "not a warning authority" in text.lower(), "high", "the hazards page does not say it is a relay, not a warning service")
    checks += check(issues, watch_path.exists(), "high", "hazards-watch.html is missing")
    checks += check(issues, camera_path.exists(), "high", "hazards-cameras.html is missing")
    checks += check(issues, "hazards-watch.html" in text and "hazards-cameras.html" in text, "medium", "the hazards hub does not link its subject pages")
    checks += check(issues, "data-reason-threshold" in watch_text, "medium", "the hazards watch page has no threshold reasons")
    checks += check(issues, "environment.data.gov.uk" in script, "medium", "the hazards app has no official flood feed")
    checks += check(issues, "earthquake.usgs.gov" in script, "medium", "the hazards app has no official earthquake feed")
    checks += check(issues, "eonet.gsfc.nasa.gov" in script, "medium", "the hazards app has no official NASA EONET feed")
    checks += check(issues, "unknown" in text.lower() or "missing" in text.lower(), "medium", "the hazards page does not explain missing data")
    return checks, issues


def site_checks():
    issues = []
    checks = 0
    page = ROOT / "ai-tests.html"
    text = page.read_text(errors="replace") if page.exists() else ""
    checks += check(issues, page.exists(), "high", "ai-tests.html is missing")
    checks += check(issues, "Automatic refresh health" in text, "medium", "the AI tests page has no refresh health panel")
    checks += check(issues, "Model run history" in text, "medium", "the AI tests page has no model run history")
    checks += check(issues, "data/ai-workforce-history.json" in text, "medium", "the AI tests page does not load the model history")
    return checks, issues


def _page_text(name):
    page = ROOT / name
    return page.read_text(errors="replace") if page.exists() else ""



def _age_hours(iso):
    if not iso:
        return 9999.0
    try:
        then = dt.datetime.fromisoformat(str(iso).replace("Z", "+00:00"))
        return max(0.0, (now() - then).total_seconds() / 3600)
    except ValueError:
        return 9999.0


def space_checks():
    issues = []
    checks = 0
    names = ("comets.json", "fireballs.json", "debris.json", "iss.json",
             "asteroids.json", "aurora.json", "space-weather.json", "deep-sky.json")
    checks += check(issues, (ROOT / "space.html").exists(), "high", "space.html is missing")
    checks += check(issues, (ROOT / "space-candidates.js").exists(), "high", "space-candidates.js is missing")
    for name in names:
        data = load(name, {})
        stamp = data.get("generated_utc") or data.get("fetched_utc")
        checks += check(issues, (ROOT / "data" / name).exists(), "high", f"data/{name} is missing")
        checks += check(issues, _age_hours(stamp) <= 1.0, "medium", f"data/{name} is older than one hour")
    text = _page_text("space.html")
    checks += check(issues, "asteroid candidates" in text.lower(), "medium", "the space page has no candidate panel")
    checks += check(issues, "not a discovery" in text.lower(), "medium", "the space page does not limit the discovery claim")
    return checks, issues


def space_candidates_checks():
    issues = []
    checks = 0
    data = load("space-candidates.json", {})
    checks += check(issues, data.get("status") == "ok", "high", "the public candidate list is not ok")
    checks += check(issues, data.get("count", 0) > 0, "high", "the public candidate list is empty")
    checks += check(issues, isinstance(data.get("new_since_last"), list), "medium", "the candidate list has no new-object field")
    checks += check(issues, "not discoveries by XieCast" in data.get("note", ""), "medium", "the candidate file does not limit the claim")
    checks += check(issues, (ROOT / "space-candidates.js").exists(), "high", "space-candidates.js is missing")
    return checks, issues

def crypto_checks():
    issues = []
    checks = 0
    manifest = load("crypto/manifest.json", {})
    universe = manifest.get("universe", {})
    checks += check(issues, (ROOT / "xiecrypto.html").exists(), "high", "xiecrypto.html is missing")
    checks += check(issues, (ROOT / "dashboard.html").exists(), "high", "dashboard.html is missing")
    checks += check(issues, universe.get("count", 0) > 0, "high", "the crypto manifest has no coins")
    checks += check(issues, manifest.get("status") == "ok", "medium", "the crypto manifest is not ok")
    checks += check(issues, bool(manifest.get("honesty_line")), "medium", "the crypto manifest has no honesty line")
    text = _page_text("xiecrypto.html")
    checks += check(issues, "investment advice" in text.lower(), "medium", "the crypto page has no investment-advice warning")
    checks += check(issues, "weather-board.html#crypto-board" in text or "weather.html#crypto-board" in text, "medium", "the crypto page does not link the live board")
    return checks, issues


def market_checks():
    issues = []
    checks = 0
    dex = load("dex-flow.json", {})
    checks += check(issues, (ROOT / "xiemarket.html").exists(), "high", "xiemarket.html is missing")
    checks += check(issues, bool(dex.get("source")), "medium", "the DEX flow file has no source")
    text = _page_text("xiemarket.html")
    checks += check(issues, "search" in text.lower(), "medium", "the market page has no search description")
    checks += check(issues, "source" in text.lower(), "medium", "the market page does not mention its source")
    checks += check(issues, "guaranteed" not in text.lower(), "medium", "the market page makes a guarantee")
    return checks, issues


def weather_checks():
    issues = []
    checks = 0
    forecast = load("forecast.json", {})
    trackers = load("trackers.json", {})
    checks += check(issues, (ROOT / "xieweather.html").exists(), "high", "xieweather.html is missing")
    checks += check(issues, (ROOT / "weather.html").exists(), "high", "weather.html is missing")
    checks += check(issues, bool(forecast.get("source")), "medium", "the forecast file has no source")
    checks += check(issues, bool(trackers.get("entries")), "medium", "the climate trackers have no entries")
    text = _page_text("weather-board.html")
    checks += check(issues, "not a warning" in text.lower(), "medium", "the weather page does not separate forecast from warning")
    checks += check(issues, "weather.html" in text, "medium", "the weather hub does not link the detailed board")
    return checks, issues



def weather_refresh_checks():
    issues = []
    checks = 0
    data = load("weather/city-refresh.json", {})
    coverage = data.get("coverage", {})
    checks += check(issues, data.get("status") == "ok", "high", "the city weather refresh is not ok")
    checks += check(issues, age(data.get("generated_utc")) is not None and age(data.get("generated_utc")) <= 1200, "medium", "the city weather refresh is older than 20 minutes")
    checks += check(issues, coverage.get("selected", 0) >= 50, "medium", "the city weather refresh covers fewer than 50 cities")
    checks += check(issues, coverage.get("with_forecast", 0) > 0, "high", "the city weather refresh has no forecasts")
    checks += check(issues, coverage.get("without_forecast") == coverage.get("selected", 0) - coverage.get("with_forecast", 0), "medium", "the city coverage counts do not add up")
    checks += check(issues, len(data.get("cities", [])) == coverage.get("selected", 0), "medium", "the city list does not match the coverage count")
    checks += check(issues, coverage.get("with_now", 0) > 0, "high", "the city refresh has no live current reading")
    checks += check(issues, coverage.get("high_risk", 0) >= 40, "medium", "the high-risk city focus is missing or too small")
    checks += check(issues, coverage.get("with_camera", 0) > 0, "medium", "no city carries a camera check")
    checks += check(issues, bool((data.get("nasa") or {}).get("source")), "medium", "the city refresh has no NASA context")
    text = _page_text("weather-board.html")
    checks += check(issues, "city refresh" in text.lower(), "medium", "the weather page has no city refresh panel")
    checks += check(issues, "no forecast" in text.lower(), "medium", "the weather page does not mark a missing city")
    script = (ROOT / "weather-refresh-v2.js").read_text(errors="replace") if (ROOT / "weather-refresh-v2.js").exists() else ""
    checks += check(issues, "High risk" in script and "city.focus" in script, "medium", "the city table has no high-risk tab")
    return checks, issues


def hazard_live_checks():
    issues = []
    checks = 0
    data = load("hazard-live.json", {})
    checks += check(issues, data.get("status") in ("ok", "partial"), "high", "the live hazard snapshot is unavailable")
    checks += check(issues, age(data.get("generated_utc")) is not None and age(data.get("generated_utc")) <= 900, "medium", "the live hazard snapshot is older than 15 minutes")
    checks += check(issues, "USGS" in data.get("sources", []) and "NASA EONET" in data.get("sources", []), "medium", "the live hazard snapshot does not name both official sources")
    checks += check(issues, (data.get("counts") or {}).get("earthquakes_last_hour", 0) >= 0, "low", "the live hazard snapshot has no earthquake count")
    checks += check(issues, "not a warning service" in data.get("limits", ""), "medium", "the live hazard snapshot does not limit the warning claim")
    page = _page_text("hazards-live.html")
    board = _page_text("hazards-board.html")
    checks += check(issues, 'id="hazard-live-body"' in page, "medium", "the hazards page has no live hazard panel")
    checks += check(issues, "every 60 seconds" in page.lower(), "medium", "the live hazard panel does not state the 60-second check")
    checks += check(issues, "not a warning service" in page.lower(), "medium", "the live hazard panel does not separate the feed from a warning")
    checks += check(issues, "NASA FIRMS" in board and "NASA Worldview" in board, "medium", "the wildfire panel does not link the NASA satellite products")
    checks += check(issues, "not an Earth-observation alert feed" in board, "medium", "the wildfire panel overstates what the ISS can detect")
    script = (ROOT / "hazard-live.js").read_text(errors="replace") if (ROOT / "hazard-live.js").exists() else ""
    checks += check(issues, "60000" in script and "earthquake.usgs.gov" in script and "eonet.gsfc.nasa.gov" in script, "medium", "the browser feed reader is missing or does not use the official feeds")
    checks += check(issues, "wheretheiss.at" in script and "not a hazard sensor" in script, "medium", "the browser feed reader has no bounded ISS context")
    return checks, issues


def camera_alert_snapshot_checks():
    issues = []
    checks = 0
    data = load("camera-alert-snapshots.json", {})
    checks += check(issues, data.get("status") == "ok", "high", "the alert camera snapshot is not ok")
    checks += check(issues, age(data.get("generated_utc")) is not None and age(data.get("generated_utc")) <= 1200, "medium", "the alert camera snapshot is older than 20 minutes")
    checks += check(issues, data.get("sampled", 0) > 0 and len(data.get("cameras", [])) > 0, "high", "the alert camera snapshot has no cameras")
    checks += check(issues, "cannot measure rainfall" in data.get("limits", ""), "medium", "the alert camera snapshot does not limit the rainfall claim")
    checks += check(issues, "not a fire confirmation" in data.get("limits", ""), "medium", "the alert camera snapshot does not limit the fire cue")
    checks += check(issues, all("cue" in c for c in data.get("cameras", [])), "medium", "a camera row has no warm-patch cue field")
    text = _page_text("weather-alerts.html")
    checks += check(issues, "camera snapshots" in text.lower(), "medium", "the alert page has no camera snapshot panel")
    checks += check(issues, "not an alert" in text.lower(), "medium", "the alert page does not limit the camera claim")
    script = (ROOT / "camera-alert-snapshots.js").read_text(errors="replace") if (ROOT / "camera-alert-snapshots.js").exists() else ""
    checks += check(issues, "Cue" in script and "c.cue" in script, "medium", "the alert page does not show the camera cue")
    return checks, issues

def smoke_watch_checks():
    issues = []
    checks = 0
    data = load("smoke-watch.json", {})
    checks += check(issues, data.get("status") == "ok", "high", "the smoke screening is not ok")
    checks += check(issues, age(data.get("generated_utc")) is not None and age(data.get("generated_utc")) <= 1200, "medium", "the smoke screening is older than 20 minutes")
    checks += check(issues, data.get("sampled", 0) > 0 and data.get("answered", 0) > 0, "high", "the smoke screening has no answered cameras")
    checks += check(issues, "not a fire confirmation" in data.get("limits", ""), "medium", "the smoke screening does not limit the fire claim")
    checks += check(issues, "No alert is sent" in data.get("limits", ""), "medium", "the smoke screening does not state the no-send rule")
    allowed = {"possible smoke", "flatter than usual", "about normal", "night", "snow?", "no history", "unavailable"}
    checks += check(issues, all(c.get("state") in allowed and "cue" in c and "satellite" in c for c in data.get("cameras", [])), "medium", "a smoke screening row is missing a state, cue or satellite field")
    checks += check(issues, (ROOT / "hazards-smoke.html").exists(), "high", "hazards-smoke.html is missing")
    text = _page_text("hazards-smoke.html")
    checks += check(issues, "smoke watch" in text.lower(), "medium", "the smoke page has no title")
    checks += check(issues, "not a fire detector and not AI" in text, "medium", "the smoke page does not limit the model claim")
    checks += check(issues, "no alert is sent" in text.lower(), "medium", "the smoke page does not state the no-send rule")
    checks += check(issues, "within 750 km" in text, "medium", "the smoke page does not limit the NASA context")
    checks += check(issues, "not a video feed" in text, "medium", "the smoke page does not limit the live-feed claim")
    script = (ROOT / "smoke-watch.js").read_text(errors="replace") if (ROOT / "smoke-watch.js").exists() else ""
    checks += check(issues, "possible smoke" in script and "satellite" in script, "medium", "the smoke page does not render the screening and satellite context")
    checks += check(issues, "setInterval(load, 60000)" in script, "medium", "the smoke page does not refresh its screening file")
    return checks, issues


def smoke_live_checks():
    issues = []
    checks = 0
    data = load("smoke-live.json", {})
    checks += check(issues, data.get("status") == "ok", "high", "the live smoke pipeline is not ok")
    checks += check(issues, data.get("sampled", 0) > 0 and data.get("answered", 0) > 0, "high", "the live smoke pipeline has no answered cameras")
    checks += check(issues, (data.get("worker") or {}).get("interval_seconds") == 60, "high", "the live smoke worker is not set to 60 seconds")
    job = data.get("job") or {}
    checks += check(issues, job.get("id") == "job-smoke-live" and job.get("refresh_seconds") == 60, "high", "the smoke live job is missing from the job list or not set to 60 seconds")
    model = data.get("model") or {}
    checks += check(issues, model.get("status") in ("not validated", "validated"), "high", "the live smoke model card has no status")
    checks += check(issues, model.get("status") != "validated" or (model.get("validation") or {}).get("false_positive_rate") is not None, "high", "a validated model has no false-positive rate")
    camera = model.get("camera_validation") or {}
    checks += check(issues, "labelled_frames" in camera and "false_positive_rate" in camera, "high", "the smoke model card has no camera-validation gate")
    checks += check(issues, "official agency" in (data.get("official_rule") or ""), "medium", "the live smoke pipeline has no official confirmation rule")
    checks += check(issues, "No alert is sent" in data.get("limits", ""), "medium", "the live smoke pipeline does not state the no-send rule")
    allowed = {"possible smoke", "flatter than usual", "about normal", "night", "snow?", "no history", "unavailable"}
    checks += check(issues, all(c.get("state") in allowed and c.get("model", {}).get("status") in ("not scored", "scored") and "official" in c for c in data.get("cameras", [])), "medium", "a live smoke row is missing a state, model gate or official gate")
    checks += check(issues, (ROOT / "hazards-smoke-live.html").exists(), "high", "hazards-smoke-live.html is missing")
    text = _page_text("hazards-smoke-live.html")
    checks += check(issues, "smoke live pipeline" in text.lower(), "medium", "the live pipeline page has no title")
    checks += check(issues, "No alert is sent" in text, "medium", "the live pipeline page does not state the no-send rule")
    checks += check(issues, "job list" in text.lower(), "medium", "the live pipeline page has no job list")
    checks += check(issues, "camera validation" in text.lower(), "medium", "the live pipeline page has no camera-validation wording")
    checks += check(issues, "model gate" in text.lower(), "medium", "the live pipeline page has no model gate")
    checks += check(issues, "official confirmation" in text.lower(), "medium", "the live pipeline page has no official confirmation gate")
    script = (ROOT / "smoke-live.js").read_text(errors="replace") if (ROOT / "smoke-live.js").exists() else ""
    checks += check(issues, "stage-live" in script and "stage-model" in script and "stage-official" in script, "medium", "the live pipeline page does not render the four stages")
    return checks, issues


def weather_alerts_checks():
    issues = []
    checks = 0
    warnings = load("metoffice-warnings.json", {})
    checks += check(issues, (ROOT / "weather-alerts.html").exists(), "high", "weather-alerts.html is missing")
    checks += check(issues, (ROOT / "hazards.html").exists(), "high", "hazards.html is missing")
    checks += check(issues, (ROOT / "cameras.html").exists(), "high", "cameras.html is missing")
    checks += check(issues, bool(warnings.get("source")), "medium", "the official warnings file has no source")
    text = _page_text("weather-alerts.html")
    checks += check(issues, "no alert is sent" in text.lower(), "medium", "the alert page does not state its send limit")
    checks += check(issues, "official" in text.lower(), "medium", "the alert page does not put official feeds first")
    return checks, issues


def agriculture_checks():
    issues = []
    checks = 0
    checks += check(issues, (ROOT / "agriculture.html").exists(), "high", "agriculture.html is missing")
    checks += check(issues, (ROOT / "weather.html").exists(), "high", "the weather board is missing")
    text = _page_text("agriculture.html")
    checks += check(issues, "planned" in text.lower(), "medium", "the agriculture page does not label the tier as planned")
    checks += check(issues, "rain" in text.lower() and "soil" in text.lower(), "medium", "the agriculture page has no rain and soil description")
    checks += check(issues, "pricing.html" in text, "medium", "the agriculture page does not link pricing")
    return checks, issues


def sports_checks():
    issues = []
    checks = 0
    live = load("sports/gbgb-live.json", {})
    checks += check(issues, (ROOT / "xiesports.html").exists(), "high", "xiesports.html is missing")
    checks += check(issues, (ROOT / "greyhounds.html").exists(), "high", "greyhounds.html is missing")
    checks += check(issues, (ROOT / "pedigrees.html").exists(), "high", "pedigrees.html is missing")
    checks += check(issues, bool(live.get("source")), "medium", "the greyhound live file has no source")
    text = _page_text("xiesports.html")
    checks += check(issues, "no tipster" in text.lower(), "medium", "the sports page has no no-tipster rule")
    checks += check(issues, "greyhounds.html" in text and "pedigrees.html" in text, "medium", "the sports hub does not link its boards")
    return checks, issues


def brain_checks():
    issues = []
    checks = 0
    brain = load("second-brain.json", {})
    checks += check(issues, (ROOT / "xiebrain.html").exists(), "high", "xiebrain.html is missing")
    checks += check(issues, (ROOT / "second-brain.html").exists(), "high", "second-brain.html is missing")
    checks += check(issues, bool(brain.get("facts")), "high", "the second brain has no facts")
    checks += check(issues, bool(brain.get("sources")), "medium", "the second brain has no sources")
    text = _page_text("xiebrain.html")
    checks += check(issues, "second-brain.html" in text, "medium", "the brain hub does not link the second brain")
    return checks, issues


def pedigree_checks():
    issues = []
    checks = 0
    winners = load("sports/wiki-race-winners.json", {})
    tree = load("sports/greyhound-family-tree.json", {})
    book = load("sports/book-pedigrees.json", {})
    races = winners.get("races", [])
    rows = [row for race in races for row in race.get("rows", [])]
    stats = tree.get("stats", {})
    years = [row.get("year") for row in rows if row.get("year")]
    checks += check(issues, len(rows) >= 5000, "high", "the race-winner file is missing or too small")
    checks += check(issues, len(races) >= 50, "medium", "the race-winner file covers too few races")
    checks += check(issues, bool(races) and all(str(r.get("page_url", "")).startswith("https://") for r in races), "high", "a race has no public source URL")
    checks += check(issues, bool(rows) and all(r.get("winner") for r in rows), "high", "a race winner has no horse or greyhound name")
    checks += check(issues, len({(r.get("name"), row.get("year"), row.get("winner")) for r in races for row in r.get("rows", [])}) == len(rows), "high", "the race-winner file has duplicate race/year/winner rows")
    checks += check(issues, bool(years) and min(years) <= 1900, "medium", "the race-winner file does not reach 1900")
    checks += check(issues, stats.get("nodes", 0) >= 1000, "high", "the greyhound family tree is missing or too small")
    checks += check(issues, stats.get("edges", 0) >= 1000, "high", "the greyhound family tree has too few parent edges")
    checks += check(issues, book.get("counts", {}).get("chains", 0) >= 1000, "medium", "the stud-book pedigree set is missing or too small")
    checks += check(issues, "not for republication" in str(tree.get("note", "")).lower(), "high", "the family tree does not carry the no-republication rule")
    return checks, issues


def _first_data(pattern):
    for path in sorted((ROOT / "data").glob(pattern)):
        try:
            return path, json.loads(path.read_text())
        except (OSError, ValueError):
            continue
    return None, {}


def pedigree_horse_checks():
    issues = []
    checks = 0
    path, data = _first_data("sports/*horse*bloodline*.json")
    checks += check(issues, path is not None, "high", "the horse bloodline file is missing")
    chains = data.get("chains") or data.get("paths") or []
    checks += check(issues, len(chains) >= 5, "high", "fewer than five horse bloodline chains")
    checks += check(issues, all(c.get("source") or c.get("sources") for c in chains), "high", "a horse chain has no source")
    checks += check(issues, all(len(c.get("nodes") or c.get("horses") or []) >= 2 for c in chains), "high", "a horse chain has fewer than two horses")
    return checks, issues


def pedigree_greyhound_checks():
    issues = []
    checks = 0
    path, data = _first_data("sports/*greyhound*family*.json")
    checks += check(issues, path is not None, "high", "the greyhound family file is missing")
    stats = data.get("stats", {})
    nodes = data.get("nodes") or data.get("dogs") or []
    edges = data.get("edges") or []
    depth = data.get("max_depth") or stats.get("max_ancestor_steps", 0)
    checks += check(issues, (len(nodes) if hasattr(nodes, "__len__") else 0) >= 1000, "high", "the greyhound tree has fewer than 1000 dogs")
    checks += check(issues, (len(edges) if hasattr(edges, "__len__") else 0) >= 1000, "high", "the greyhound tree has fewer than 1000 parent edges")
    checks += check(issues, depth >= 3, "medium", "the greyhound tree is shallower than three generations")
    return checks, issues


def weather_towns_checks():
    issues = []
    checks = 0
    path, data = _first_data("weather/towns*.json")
    checks += check(issues, path is not None, "high", "the town weather file is missing")
    places = data.get("places") or data.get("towns") or []
    checks += check(issues, len(places) >= 50, "high", "fewer than 50 towns have weather")
    checks += check(issues, all(p.get("name") and p.get("lat") is not None and p.get("lon") is not None for p in places), "high", "a town has no name or coordinates")
    checks += check(issues, all(p.get("current") or p.get("days") for p in places), "high", "a town has no current weather or forecast")
    checks += check(issues, "open-meteo" in str(data.get("source", "")).lower(), "medium", "the town file does not name Open-Meteo")
    return checks, issues


def power_europe_checks():
    issues = []
    checks = 0
    path, data = _first_data("power/outages-europe.json")
    checks += check(issues, path is not None, "high", "the European outage file is missing")
    outages = data.get("outages") or []
    countries = {o.get("country") for o in outages if o.get("country")}
    checks += check(issues, len(countries) >= 3, "high", "fewer than three European countries have outage data")
    checks += check(issues, len(data.get("sources") or []) >= 3, "medium", "fewer than three outage sources are named")
    checks += check(issues, bool(data.get("coverage")) and "not a complete" in str(data.get("coverage", "")).lower(), "medium", "the outage file has no honest coverage note")
    return checks, issues


def power_world_checks():
    issues = []
    checks = 0
    path, data = _first_data("power/outages-world.json")
    checks += check(issues, path is not None, "high", "the world outage file is missing")
    countries = data.get("countries") or data.get("country_blocks") or []
    outages = data.get("outages") or []
    checks += check(issues, len(countries) >= 5, "high", "fewer than five country blocks are present")
    checks += check(issues, len(outages) > 0, "high", "the world outage file has no outages")
    checks += check(issues, len(data.get("sources") or []) >= 3, "medium", "fewer than three outage sources are named")
    coverage_text = (str(data.get("coverage", "")) + " " + str(data.get("note", ""))).lower()
    checks += check(issues, "not complete" in coverage_text or "not every" in coverage_text, "high", "the world outage file has no honest coverage note")
    checks += check(issues, all(c.get("name") and c.get("outages") is not None for c in countries), "high", "a country block has no name or outage list")
    return checks, issues


def power_globe_checks():
    issues = []
    checks = 0
    text = ""
    for name in ("weather-globe-v18.js", "weather-globe-v19.js", "weather-globe-v20.js", "weather-globe.html"):
        path = ROOT / name
        if path.exists():
            text += path.read_text(errors="replace").lower()
    checks += check(issues, bool(text), "high", "the weather globe files are missing")
    checks += check(issues, "outages-world.json" in text, "high", "the globe does not read the world outage file")
    checks += check(issues, "power" in text and ("bolt" in text or "outage" in text), "high", "the globe has no power outage symbol")
    checks += check(issues, "planned" in text and "unplanned" in text, "medium", "the globe does not separate planned and unplanned outages")
    return checks, issues


def multichain_wallets_checks():
    issues = []
    checks = 0
    path, data = _first_data("wallets/*multichain*.json")
    checks += check(issues, path is not None, "high", "the multichain wallet index is missing")
    chains = data.get("chains") or []
    addresses = data.get("addresses") or []
    checks += check(issues, len(chains) >= 6, "high", "fewer than six chains are indexed")
    checks += check(issues, len(addresses) >= 100, "high", "fewer than 100 known wallets are indexed")
    checks += check(issues, all(a.get("address") and a.get("chains") and a.get("source") for a in addresses), "high", "a wallet row has no address, chain list or source")
    checks += check(issues, "not every wallet" in str(data.get("note", "")).lower() or "not complete" in str(data.get("note", "")).lower(), "high", "the wallet index does not state that it is not every wallet")
    checks += check(issues, "alch_" not in str(data), "high", "the wallet index contains an API key")
    return checks, issues


def weather_symbols_checks():
    issues = []
    checks = 0
    text = ""
    for name in ("weather-globe.html", "weather-globe-v18.js", "weather-globe-v19.js", "weather-globe-v20.js"):
        path = ROOT / name
        if path.exists():
            text += path.read_text(errors="replace").lower()
    checks += check(issues, bool(text), "high", "the weather globe files are missing")
    for key in ("sun", "cloud", "rain", "showers", "storm", "snow", "fog", "wind"):
        checks += check(issues, key in text, "medium", f"the weather globe has no {key} symbol")
    return checks, issues


def research_checks():
    issues = []
    checks = 0
    brain = load("second-brain.json", {})
    checks += check(issues, (ROOT / "xieresearch.html").exists(), "high", "xieresearch.html is missing")
    checks += check(issues, len(brain.get("sources", [])) > 0, "medium", "there are no research sources to show")
    text = _page_text("xieresearch.html")
    checks += check(issues, "source" in text.lower(), "medium", "the research page does not name sources")
    checks += check(issues, "xiedata.html" in text, "medium", "the research page does not link the data register")
    return checks, issues


def pricing_checks():
    issues = []
    checks = 0
    checks += check(issues, (ROOT / "pricing.html").exists(), "high", "pricing.html is missing")
    text = _page_text("pricing.html")
    for needle in ("£29", "£49", "£129", "agriculture"):
        checks += check(issues, needle in text.lower(), "medium", f"the pricing page is missing {needle}")
    checks += check(issues, "not a checkout" in text.lower(), "medium", "the pricing page does not say it is a plan")
    checks += check(issues, "join.html" in text, "medium", "the pricing page does not link the founder page")
    return checks, issues


def data_register_checks():
    issues = []
    checks = 0
    checks += check(issues, (ROOT / "xiedata.html").exists(), "high", "xiedata.html is missing")
    text = _page_text("xiedata.html")
    checks += check(issues, "source" in text.lower(), "medium", "the data register does not name sources")
    checks += check(issues, "xiecrypto.html" in text and "xieweather.html" in text, "medium", "the data register does not link its boards")
    checks += check(issues, "unknown" in text.lower(), "medium", "the data register does not explain missing data")
    return checks, issues


def team_checks():
    issues = []
    checks = 0
    workforce = load("ai-workforce.json", {})
    checks += check(issues, (ROOT / "xie-team.html").exists(), "high", "xie-team.html is missing")
    checks += check(issues, len(workforce.get("agents", [])) == 7, "high", "the workforce does not have seven roles")
    checks += check(issues, (ROOT / "ai-tests.html").exists(), "high", "ai-tests.html is missing")
    text = _page_text("xie-team.html")
    checks += check(issues, "five workers now" in text.lower(), "medium", "the team page does not state five workers now")
    checks += check(issues, "seven roles" in text.lower(), "medium", "the team page does not state seven roles planned")
    return checks, issues


def guide_checks():
    issues = []
    checks = 0
    for name in ("xie-roadmap.html", "xie-about.html", "xie-contact.html", "sectors.html"):
        checks += check(issues, (ROOT / name).exists(), "high", f"{name} is missing")
    checks += check(issues, "no invented dates" in _page_text("xie-roadmap.html").lower(), "medium", "the roadmap page has no no-invented-dates rule")
    checks += check(issues, "hello@xiecast.com" in _page_text("xie-contact.html"), "medium", "the contact page has no email")
    return checks, issues


def camera_alerts_checks():
    issues = []
    checks = 0
    checks += check(issues, (ROOT / "xiecamera-alerts.html").exists(), "high", "xiecamera-alerts.html is missing")
    text = _page_text("xiecamera-alerts.html")
    checks += check(issues, "no automatic warning" in text.lower(), "medium", "the camera alert page does not state its send limit")
    checks += check(issues, "cameras.html" in text and "hazards.html" in text, "medium", "the camera alert page does not link its sources")
    checks += check(issues, "camera snapshots" in text.lower(), "medium", "the camera alert page does not link the alert-review snapshots")
    return checks, issues


def flight_alerts_checks():
    issues = []
    checks = 0
    checks += check(issues, (ROOT / "xieflight-alerts.html").exists(), "high", "xieflight-alerts.html is missing")
    text = _page_text("xieflight-alerts.html")
    checks += check(issues, "official" in text.lower(), "medium", "the flight alert page does not require an official source")
    checks += check(issues, "cancelled" in text.lower(), "medium", "the flight alert page does not explain cancellation")
    checks += check(issues, "flight-alerts.html" in text, "medium", "the flight alert page does not link the live alerts")
    return checks, issues

CHECKS = {
    "camera": camera_checks,
    "space": space_checks,
    "space_candidates": space_candidates_checks,
    "camera_alerts": camera_alerts_checks,
    "flight_alerts": flight_alerts_checks,
    "crypto": crypto_checks,
    "market": market_checks,
    "weather": weather_checks,
    "weather_refresh": weather_refresh_checks,
    "hazard_live": hazard_live_checks,
    "weather_alerts": weather_alerts_checks,
    "camera_alert_snapshot": camera_alert_snapshot_checks,
    "smoke_watch": smoke_watch_checks,
    "smoke_live": smoke_live_checks,
    "agriculture": agriculture_checks,
    "sports": sports_checks,
    "pedigree": pedigree_checks,
    "pedigree_horse": pedigree_horse_checks,
    "pedigree_greyhound": pedigree_greyhound_checks,
    "weather_towns": weather_towns_checks,
    "power_europe": power_europe_checks,
    "weather_symbols": weather_symbols_checks,
    "multichain_wallets": multichain_wallets_checks,
    "power_world": power_world_checks,
    "power_globe": power_globe_checks,
    "brain": brain_checks,
    "research": research_checks,
    "pricing": pricing_checks,
    "data_register": data_register_checks,
    "team": team_checks,
    "guide": guide_checks,
    "xiescan": xiescan_checks,
    "xiesea": xiesea_checks,
    "hazards": hazards_checks,
    "flood_sources": flood_sources_checks,
    "site": site_checks,
    "flight_reader": flight_reader_checks,
    "flight_consistency": flight_consistency_checks,
    "flight_timeline": flight_timeline_checks,
    "red_team": red_team_checks,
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


def print_list(concepts, workforce, schedule):
    agents = {a["id"]: a["name"] for a in workforce.get("agents", [])}
    for concept in concepts.get("concepts", []):
        print(f"{concept['name']} [{concept.get('status')}]")
        for workload in concept.get("workloads", []):
            owner = agents.get(workload.get("assigned_to"), "unassigned")
            print(f"  {workload['id']:20} {workload.get('status'):8} {owner:20} {workload.get('name')}")
    print("\nSchedule")
    for job in sorted(schedule.get("jobs", []), key=lambda j: j.get("order", 0)):
        owner = agents.get(next((w.get("assigned_to") for c in concepts.get("concepts", []) if c.get("id") == job.get("concept") for w in c.get("workloads", []) if w.get("id") == job.get("workload")), None), "unassigned")
        print(f"  {job.get('order', 0):>2} {job.get('id', ''):22} {job.get('concept', '')}/{job.get('workload', ''):18} {owner:20} {job.get('status')}")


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
            chosen = pick_agent(workforce, workload.get("check"), load_by_agent)
            if not chosen:
                continue
            workload["assigned_to"] = chosen["id"]
            load_by_agent[chosen["id"]] = load_by_agent.get(chosen["id"], 0) + 1
    concepts["updated_utc"] = iso(now())
    CONCEPTS.write_text(json.dumps(concepts, indent=2) + "\n")


def pick_agent(workforce, skill, load_by_agent):
    candidates = []
    for agent in workforce.get("agents", []):
        if agent.get("role") != "worker" and skill != "red_team":
            continue
        skills = set(agent.get("skills", []))
        if skill in skills or (skill == "flight_reader" and "flight" in skills) or (skill == "flight_consistency" and "consistency" in skills) or (skill in ("xiescan", "xiesea", "hazards", "hazard_live", "site", "crypto", "market", "weather", "weather_refresh", "weather_alerts", "camera_alert_snapshot", "agriculture", "sports", "brain", "research", "pricing", "data_register", "team", "guide", "camera_alerts", "flight_alerts", "space", "space_candidates", "smoke_watch", "smoke_live") and "site" in skills):
            candidates.append(agent)
    if not candidates:
        return None
    return min(candidates, key=lambda a: (load_by_agent.get(a["id"], 0), a["id"]))


DECISION_RANK = {"propose_publish": 0, "review": 1, "escalate": 2, "block": 3}


def _model_brief(jobs, vote):
    return {
        "vote": vote,
        "worker_results": [
            {"id": j.get("id"), "workload": j.get("workload"), "status": j.get("status"), "checks": j.get("checks"), "failed": j.get("failed")}
            for j in jobs if j.get("check") not in ("red_team", "none")
        ],
        "red_team_result": next(({"id": j.get("id"), "status": j.get("status"), "issues": j.get("issues")} for j in jobs if j.get("check") == "red_team"), None),
        "rule": "5-0 strong, 4-1 review, 3-2 or split escalate, official contradiction blocks.",
    }


def red_team_ai_review(vote, jobs, workforce):
    policy = workforce.get("model_policy", {}).get("red_team", {})
    if not is_configured(policy):
        return {"status": "rules_only", "message": "No red-team model configured; the deterministic red-team checks ran."}
    system = (
        "You are the independent red team for XieFlight. You do not vote. "
        "Your job is to attack the result, not to agree with it. "
        "Return only JSON with keys: challenge (true or false), summary (short string), questions (array of short strings). "
        "Challenge when an alert lacks an official match, a cancellation lacks a source, an official board contradicts the alert, or the evidence is stale."
    )
    user = json.dumps(_model_brief(jobs, vote), indent=2)
    result = call_model(policy, system, user, temperature=policy.get("temperature", 0.7))
    if result.get("status") != "ok":
        return {"status": result.get("status"), "provider": result.get("provider"), "model": result.get("model"), "message": result.get("message", "")}
    data = result.get("json") or {}
    if not isinstance(data.get("challenge"), bool):
        return {"status": "invalid", "provider": result.get("provider"), "model": result.get("model"), "message": "The red-team model returned no boolean challenge."}
    challenge = data["challenge"]
    guardrail = ""
    if challenge and vote.get("decision") == "propose_publish":
        vote["decision"] = "review"
        vote["reason"] = "The red-team model raised a challenge. The manager must resolve it before a human approves."
        guardrail = "upgraded to review"
    return {
        "status": "ok",
        "provider": result.get("provider"),
        "model": result.get("model"),
        "challenge": challenge,
        "summary": data.get("summary", ""),
        "questions": data.get("questions", [])[:5],
        "guardrail": guardrail,
    }


def manager_ai_review(vote, jobs, workforce):
    policy = workforce.get("model_policy", {}).get("manager", {})
    if not is_configured(policy):
        return {"status": "rules_only", "message": "No manager model configured; the deterministic manager rules ran."}
    system = (
        "You are the tier-2 manager for XieFlight. You do not vote and you cannot send or publish. "
        "Return only JSON with keys: decision (propose_publish, review, escalate or block), note (short string), risks (array of short strings), questions (array of short strings). "
        "Never choose less caution than the rule result. An official-board failure means block. A red-team challenge means review or block. "
        "Do not think out loud. Return the JSON directly. /no_think"
    )
    user = json.dumps(_model_brief(jobs, vote), indent=2)
    result = call_model(policy, system, user, temperature=policy.get("temperature", 0))
    if result.get("status") != "ok":
        return {"status": result.get("status"), "provider": result.get("provider"), "model": result.get("model"), "message": result.get("message", "")}
    data = result.get("json") or {}
    recommended = data.get("decision")
    if recommended not in DECISION_RANK:
        return {"status": "invalid", "provider": result.get("provider"), "model": result.get("model"), "recommended_decision": recommended, "message": "The manager model returned no valid decision."}
    guardrail = ""
    if recommended in DECISION_RANK:
        if DECISION_RANK[recommended] > DECISION_RANK.get(vote.get("decision"), 0):
            vote["decision"] = recommended
            vote["reason"] = data.get("note") or "The manager model escalated the decision."
            guardrail = "manager made the decision more cautious"
        elif DECISION_RANK[recommended] < DECISION_RANK.get(vote.get("decision"), 0):
            guardrail = "ignored a less cautious manager recommendation"
    return {
        "status": "ok",
        "provider": result.get("provider"),
        "model": result.get("model"),
        "recommended_decision": recommended,
        "note": data.get("note", ""),
        "risks": data.get("risks", [])[:5],
        "questions": data.get("questions", [])[:5],
        "guardrail": guardrail,
    }


def build_vote(jobs, workforce):
    voters = [a for a in workforce.get("agents", []) if a.get("role") == "worker" and a.get("votes")]
    votes = []
    for agent in voters:
        job = next((j for j in jobs if j.get("assigned_to") == agent["id"] and j.get("check") not in ("red_team", "none")), None)
        if job is None:
            value = "abstain"
        elif job.get("status") == "pass":
            value = "yes"
        elif job.get("status") == "fail":
            value = "no"
        else:
            value = "abstain"
        votes.append({"agent": agent["id"], "name": agent["name"], "job": job.get("id") if job else None, "vote": value})
    counts = {k: sum(1 for v in votes if v["vote"] == k) for k in ("yes", "no", "abstain")}
    if counts["abstain"]:
        result = f"{counts['yes']}-{counts['no']}-{counts['abstain']}"
    else:
        result = f"{counts['yes']}-{counts['no']}"
    rules = workforce.get("voting", {}).get("rules", {})
    rule = rules.get(result, "blocked")
    official = next((j for j in jobs if j.get("workload") == "official-check"), None)
    official_ok = bool(official and official.get("status") == "pass")
    red = next((j for j in jobs if j.get("check") == "red_team"), None)
    red_status = red.get("status") if red else "missing"
    manager = next((a for a in workforce.get("agents", []) if a.get("role") == "manager"), None)
    if not official_ok:
        decision, reason = "block", "The official board job did not pass. No claim can be published."
    elif red_status == "challenge":
        decision, reason = "review", "The red team raised a challenge. The manager must resolve it before a human approves."
    elif rule == "strong":
        decision, reason = "propose_publish", "5-0 vote and no red-team challenge. The manager may propose a message; a human still approves."
    elif rule == "review":
        decision, reason = "review", "4-1 vote. The manager must review the dissenting worker."
    elif rule == "escalate":
        decision, reason = "escalate", "3-2 or split vote. Send to the human; do not publish."
    else:
        decision, reason = "block", "The vote did not reach a usable rule."
    return {
        "voters": len(voters),
        "votes": votes,
        "counts": counts,
        "result": result,
        "rule": rule,
        "official_board_pass": official_ok,
        "red_team": red_status,
        "manager": manager.get("id") if manager else None,
        "manager_tier": manager.get("tier", 2) if manager else 2,
        "decision": decision,
        "reason": reason,
        "manager_review_required": True,
        "autonomous_send": False,
    }


def append_history(payload):
    try:
        history = json.loads(HISTORY.read_text())
        if not isinstance(history, list):
            history = []
    except (OSError, ValueError):
        history = []
    manager = payload.get("ai", {}).get("manager", {})
    red_team = payload.get("ai", {}).get("red_team", {})
    entry = {
        "generated_utc": payload.get("generated_utc"),
        "local_team": payload.get("local_team", False),
        "decision": payload.get("vote", {}).get("decision"),
        "manager_status": manager.get("status"),
        "red_team_status": red_team.get("status"),
        "manager_model": manager.get("model") or "rules_only",
        "red_team_model": red_team.get("model") or "rules_only",
        "manager_guardrail": manager.get("guardrail", ""),
        "red_team_guardrail": red_team.get("guardrail", ""),
        "workers_passing": payload.get("summary", {}).get("passing"),
        "checks": payload.get("summary", {}).get("checks"),
        "failed": payload.get("summary", {}).get("failed"),
    }
    if history and history[0].get("generated_utc") == entry["generated_utc"]:
        history[0] = entry
    else:
        history.insert(0, entry)
    HISTORY.write_text(json.dumps(history[:50], indent=2) + "\n")


def run(concepts, workforce, schedule, only_concept=None, local_team=False):
    by_key = {}
    for concept in concepts.get("concepts", []):
        for workload in concept.get("workloads", []):
            by_key[f"{concept['id']}/{workload['id']}"] = (concept, workload)

    jobs = []
    active_total = active_passed = active_failed = 0
    total_checks = total_issues = schedule_passed = schedule_failed = picked_up = challenges = 0
    load_by_agent = {}
    for concept in concepts.get("concepts", []):
        for workload in concept.get("workloads", []):
            if workload.get("assigned_to"):
                load_by_agent[workload["assigned_to"]] = load_by_agent.get(workload["assigned_to"], 0) + 1

    ordered = sorted(schedule.get("jobs", []), key=lambda j: j.get("order", 0))
    for index, job in enumerate(ordered):
        if only_concept and job.get("concept") != only_concept:
            continue
        concept, workload = by_key.get(f"{job.get('concept')}/{job.get('workload')}", (None, None))
        result = {
            "order": job.get("order"),
            "id": job.get("id"),
            "concept": job.get("concept"),
            "workload": job.get("workload"),
            "check": job.get("check"),
            "assigned_to": workload.get("assigned_to") if workload else None,
            "checks": 0,
            "failed": 0,
            "issues": [],
            "status": "pending",
            "next_job": ordered[index + 1].get("id") if index + 1 < len(ordered) else None,
        }
        if concept is None or workload is None:
            result["status"] = "missing"
            result["issues"] = [{"severity": "high", "message": "schedule job points at a missing workload"}]
            total_issues += 1
            jobs.append(result)
            continue
        is_active = concept.get("status") == "active" and workload.get("status") == "active"
        if is_active:
            active_total += 1
        if not result["assigned_to"]:
            chosen = pick_agent(workforce, job.get("check"), load_by_agent)
            if chosen:
                workload["assigned_to"] = chosen["id"]
                result["assigned_to"] = chosen["id"]
                load_by_agent[chosen["id"]] = load_by_agent.get(chosen["id"], 0) + 1
        if job.get("check") == "none":
            result["status"] = "manual"
        elif not result["assigned_to"]:
            result["status"] = "unassigned"
            result["issues"] = [{"severity": "high", "message": "no agent has the skill for this job"}]
            total_issues += 1
        else:
            fn = CHECKS.get(job.get("check"))
            if fn is None:
                result["status"] = "missing"
                result["issues"] = [{"severity": "high", "message": "unknown check " + str(job.get("check"))}]
                total_issues += 1
            else:
                checks, issues = fn()
                total_checks += checks
                if job.get("check") == "red_team":
                    result.update({"checks": checks, "failed": 0, "issues": issues, "status": "challenge" if issues else "pass"})
                    challenges += 1 if issues else 0
                    schedule_passed += 1 if not issues else 0
                    if not is_active:
                        picked_up += 1
                else:
                    result.update({"checks": checks, "failed": len(issues), "issues": issues, "status": "pass" if not issues else "fail"})
                    total_issues += len(issues)
                    schedule_passed += 1 if not issues else 0
                    schedule_failed += 1 if issues else 0
                    if is_active:
                        active_passed += 1 if not issues else 0
                        active_failed += 1 if issues else 0
                    else:
                        picked_up += 1
        jobs.append(result)

    CONCEPTS.write_text(json.dumps(concepts, indent=2) + "\n")

    report_concepts = []
    for concept in concepts.get("concepts", []):
        rows = []
        for workload in concept.get("workloads", []):
            related = [j for j in jobs if j.get("concept") == concept["id"] and j.get("workload") == workload["id"]]
            failed = sum(j.get("failed", 0) for j in related)
            if any(j.get("status") == "fail" for j in related):
                status = "fail"
            elif any(j.get("status") == "challenge" for j in related):
                status = "challenge"
            elif any(j.get("status") == "pass" for j in related):
                status = "pass"
            elif any(j.get("status") == "manual" for j in related):
                status = "manual"
            else:
                status = workload.get("status", "queued")
            rows.append({
                "id": workload["id"],
                "name": workload.get("name"),
                "status": status,
                "assigned_to": workload.get("assigned_to"),
                "checks": sum(j.get("checks", 0) for j in related),
                "failed": failed,
                "issues": [i for j in related for i in j.get("issues", [])],
            })
        report_concepts.append({"id": concept["id"], "name": concept["name"], "status": concept.get("status"), "description": concept.get("description"), "workloads": rows})

    report_agents = []
    for agent in workforce.get("agents", []):
        owned = [f"{c['id']}/{w['id']}" for c in concepts.get("concepts", []) for w in c.get("workloads", []) if w.get("assigned_to") == agent["id"]]
        done = [j for j in jobs if j.get("assigned_to") == agent["id"] and j.get("status") in ("pass", "fail", "challenge")]
        failed = sum(j.get("failed", 0) for j in done)
        challenged = any(j.get("status") == "challenge" for j in done)
        report_agents.append({
            "id": agent["id"],
            "name": agent["name"],
            "role": agent.get("role", "worker"),
            "votes": bool(agent.get("votes")),
            "skills": agent.get("skills", []),
            "preferred": agent.get("preferred"),
            "tier": agent.get("tier", workforce.get("autonomy", {}).get("current_tier", 1)),
            "assigned": owned,
            "load": len(owned),
            "jobs_done": len(done),
            "checks": sum(j.get("checks", 0) for j in done),
            "failed": failed,
            "status": "fail" if failed else ("challenge" if challenged else ("pass" if done else "idle")),
        })

    vote = build_vote(jobs, workforce)
    if local_team:
        with LocalServer("red_team"):
            red_ai = red_team_ai_review(vote, jobs, workforce)
        with LocalServer("manager"):
            manager_ai = manager_ai_review(vote, jobs, workforce)
    else:
        red_ai = red_team_ai_review(vote, jobs, workforce)
        manager_ai = manager_ai_review(vote, jobs, workforce)
    for agent in report_agents:
        if agent.get("role") == "manager":
            agent["status"] = vote["decision"]
            agent["decision"] = vote["decision"]
        if agent.get("role") == "red_team" and vote.get("red_team") == "challenge":
            agent["status"] = "challenge"
    payload = {
        "generated_utc": iso(now()),
        "mode": workforce.get("mode", "supervised"),
        "local_team": bool(local_team),
        "supervisor": workforce.get("supervisor"),
        "rule": workforce.get("rule"),
        "model_policy": workforce.get("model_policy", {}),
        "schedule_rule": schedule.get("rule"),
        "autonomy": {
            "current_tier": workforce.get("autonomy", {}).get("current_tier", 1),
            "target_tier": workforce.get("autonomy", {}).get("target_tier", 3),
            "target_reliability": workforce.get("autonomy", {}).get("target_reliability", 0.999),
            "tier_3_ready": False,
            "reason": "Tier 2 now. Tier 3 needs a long clean run, a rollback path and a supervisor gate for passenger alerts.",
        },
        "summary": {
            "agents": len(workforce.get("agents", [])),
            "workers": sum(1 for a in workforce.get("agents", []) if a.get("role") == "worker"),
            "manager": sum(1 for a in workforce.get("agents", []) if a.get("role") == "manager"),
            "red_team": sum(1 for a in workforce.get("agents", []) if a.get("role") == "red_team"),
            "concepts": len(report_concepts),
            "active_concepts": sum(1 for c in report_concepts if c["status"] == "active"),
            "active_workloads": active_total,
            "assigned": sum(1 for c in concepts.get("concepts", []) if c.get("status") == "active" for w in c.get("workloads", []) if w.get("status") == "active" and w.get("assigned_to")),
            "passing": active_passed,
            "failing": active_failed,
            "checks": total_checks,
            "failed": total_issues,
            "schedule_jobs": len(jobs),
            "schedule_passed": schedule_passed,
            "schedule_failed": schedule_failed,
            "picked_up": picked_up,
            "challenges": challenges,
            "ai_manager": manager_ai.get("status"),
            "ai_red_team": red_ai.get("status"),
        },
        "concepts": report_concepts,
        "agents": report_agents,
        "schedule": jobs,
        "vote": vote,
        "ai": {"manager": manager_ai, "red_team": red_ai},
    }
    OUT.write_text(json.dumps(payload, indent=2) + "\n")
    append_history(payload)
    print(f"wrote {OUT.relative_to(ROOT)}: {active_passed}/{active_total} worker jobs passing, {picked_up} next jobs picked up, {challenges} challenges, vote {vote['result']} -> {vote['decision']} (manager {manager_ai.get('status')}, red team {red_ai.get('status')})")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--list", action="store_true", help="show concepts, workloads and owners")
    parser.add_argument("--assign", nargs=2, metavar=("AGENT", "CONCEPT/WORKLOAD"), help="switch an agent to another workload")
    parser.add_argument("--auto", action="store_true", help="assign active unowned workloads to the least-loaded agent")
    parser.add_argument("--concept", help="run one concept only")
    parser.add_argument("--local-team", action="store_true", help="start the manager and red-team models one at a time, then stop them")
    args = parser.parse_args()

    concepts = json.loads(CONCEPTS.read_text())
    workforce = json.loads(WORKFORCE.read_text())
    schedule = json.loads(SCHEDULE.read_text())
    if args.list:
        print_list(concepts, workforce, schedule)
        return 0
    if args.assign:
        assign(concepts, args.assign[0], args.assign[1])
        return 0
    if args.auto:
        auto_assign(concepts, workforce)
        print_list(concepts, workforce, schedule)
        return 0
    return run(concepts, workforce, schedule, args.concept, args.local_team)


if __name__ == "__main__":
    raise SystemExit(main())
