#!/usr/bin/env python3
"""Build the Xie Hacker Tracker data from GDELT, MITRE ATT&CK and CISA KEV.

GDELT is a news index. The location on the map is the rough country where the
report placed the event, not the attacker's location. Reports are unverified.
"""
import argparse
import datetime as dt
import hashlib
import html
import io
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
import zipfile
from urllib.parse import urlparse

GDELT_LAST = "https://data.gdeltproject.org/gdeltv2/lastupdate.txt"
GDELT_BASE = "https://data.gdeltproject.org/gdeltv2/"
CYBER_THEMES = {
    "CYBER_ATTACK",
    "CYBERCRIME",
    "CRIME_CYBERCRIME",
    "TAX_FNCACT_HACKER",
    "TAX_FNCACT_HACKERS",
}
UA = {"User-Agent": "XieCast-hacker-tracker/1.0"}
MAX_INCIDENTS = 5000
HISTORY_MAX = 5000
ATTACK_RE = re.compile(r"\b(attack|attacks|breach|breached|ransomware|hack|hacked|hacker|hackers|malware|phishing|exploit|exploited|ddos|cyberattack|cyber-attack|cyber attack|stolen|compromised|data leak|leaked|spyware|trojan|botnet|cyber fraud|cybercrime|scam)\b", re.I)
BUSINESS_RE = re.compile(r"\b(tender offer|acquisition|merger|appoints|appointment|partnership|funding|investment|stock|shares|revenue|earnings|market size|spending|contract award|launches|unveils|hiring|job|conference|webinar|award|ranking|rankings|index|survey|report|study|forecast|outlook|market|jobs|careers|salary|summit|training|course|certification|wants|urges|law|sanctioned|bill|congress|senate|parliament|regulators|policy|regulation|boost|capabilities|help)\b", re.I)


def fetch(url, timeout=120):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def clean(text, limit):
    text = re.sub(r"<[^>]+>", " ", text or "")
    text = html.unescape(text)
    text = re.sub(r"\s+", " ", text).strip()
    return text[:limit]


def parse_gkg_ts(value):
    try:
        return dt.datetime.strptime(value, "%Y%m%d%H%M%S").replace(tzinfo=dt.timezone.utc)
    except ValueError:
        return None


def gkg_urls(files):
    raw = fetch(GDELT_LAST, 60).decode("utf-8", "replace")
    latest = None
    for line in raw.splitlines():
        parts = line.split()
        if parts and parts[-1].endswith(".gkg.csv.zip"):
            latest = parts[-1]
            break
    if not latest:
        raise RuntimeError("GDELT lastupdate did not list a GKG file")
    name = latest.rsplit("/", 1)[-1]
    stamp = name.split(".", 1)[0]
    start = parse_gkg_ts(stamp)
    if not start:
        raise RuntimeError("Could not parse GDELT timestamp %r" % stamp)
    urls = []
    for i in range(files):
        ts = start - dt.timedelta(minutes=15 * i)
        urls.append((ts, GDELT_BASE + ts.strftime("%Y%m%d%H%M%S") + ".gkg.csv.zip"))
    return urls


def parse_locations(raw, fips):
    country = None
    city = None
    state = None
    for item in (raw or "").split(";"):
        parts = item.split("#")
        if len(parts) < 7:
            continue
        try:
            kind = int(parts[0])
            lat = float(parts[5])
            lon = float(parts[6])
        except (ValueError, TypeError):
            continue
        if not (-90 <= lat <= 90 and -180 <= lon <= 180):
            continue
        fullname = clean(parts[1], 160)
        code = clean(parts[2], 8)
        candidate = {"kind": kind, "fullname": fullname, "code": code, "lat": lat, "lon": lon}
        if kind == 1 and country is None:
            country = candidate
        elif kind in (3, 4) and city is None:
            city = candidate
        elif kind == 2 and state is None:
            state = candidate
    chosen = country or city or state
    if not chosen:
        return None
    if chosen["kind"] == 1:
        country_name = fips.get(chosen["code"]) or chosen["fullname"] or chosen["code"]
    else:
        bits = [b.strip() for b in chosen["fullname"].split(",") if b.strip()]
        country_name = fips.get(chosen["code"]) or (bits[-1] if bits else chosen["code"])
    return {
        "location_name": chosen["fullname"],
        "country": country_name,
        "country_code": chosen["code"],
        "lat": round(chosen["lat"], 4),
        "lon": round(chosen["lon"], 4),
        "location_kind": "country" if chosen["kind"] == 1 else "place",
    }


def title_from(url, source, extras):
    m = re.search(r"<PAGE_TITLE>(.*?)</PAGE_TITLE>", extras or "", re.S | re.I)
    if m:
        title = clean(m.group(1), 220)
        if title:
            for sep in (" | ", " — ", " – ", " - "):
                suffix = sep + source
                if source and title.lower().endswith(suffix.lower()):
                    title = title[:-len(suffix)].strip()
            trimmed = re.sub(r"\s+[|—–]\s+[^|—–]{2,30}$", "", title).strip()
            if trimmed and len(trimmed) >= 12:
                title = trimmed
            return title
    path = urlparse(url).path.rstrip("/")
    slug = path.rsplit("/", 1)[-1] if path else ""
    slug = re.sub(r"\.(html?|php|aspx?)$", "", slug, flags=re.I)
    slug = re.sub(r"[-_]+", " ", slug).strip()
    if slug and not re.fullmatch(r"\d+", slug):
        return slug[:1].upper() + slug[1:220]
    return "%s cyber report" % (source or "News")


def build_incidents(files, fips):
    incidents = {}
    seen_titles = set()
    sources = set()
    latest = None
    for ts, url in gkg_urls(files):
        try:
            raw = fetch(url, 120)
        except urllib.error.HTTPError as exc:
            if exc.code == 404:
                continue
            raise
        if latest is None or ts > latest:
            latest = ts
        try:
            zf = zipfile.ZipFile(io.BytesIO(raw))
            text = zf.read(zf.namelist()[0]).decode("utf-8", "replace")
        except (zipfile.BadZipFile, IndexError):
            continue
        for line in text.splitlines():
            fields = line.split("\t")
            if len(fields) < 27:
                continue
            themes = set()
            for token in fields[8].split(";"):
                theme = token.split(",", 1)[0].strip()
                if theme in CYBER_THEMES:
                    themes.add(theme)
            if not themes:
                continue
            source_url = fields[4].strip()
            if not source_url.startswith(("http://", "https://")) or ".onion" in source_url.lower():
                continue
            source = clean(fields[3], 80)
            if not source:
                continue
            loc = parse_locations(fields[10], fips)
            if not loc:
                continue
            when = parse_gkg_ts(fields[1])
            if not when:
                continue
            key = hashlib.sha1(source_url.encode("utf-8")).hexdigest()[:16]
            if key in incidents:
                incidents[key]["themes"] = sorted(set(incidents[key]["themes"]) | themes)
                continue
            title = title_from(source_url, source, fields[26] if len(fields) > 26 else "")
            hay = title.lower()
            if not ATTACK_RE.search(hay) or BUSINESS_RE.search(hay):
                continue
            title_key = re.sub(r"[^a-z0-9]+", " ", title.lower()).strip()
            if title_key in seen_titles:
                continue
            seen_titles.add(title_key)
            incidents[key] = {
                "id": key,
                "title": title,
                "source": source,
                "source_url": source_url,
                "published": when.isoformat().replace("+00:00", "Z"),
                "themes": sorted(themes),
                "location_name": loc["location_name"],
                "country": loc["country"],
                "country_code": loc["country_code"],
                "lat": loc["lat"],
                "lon": loc["lon"],
                "location_kind": loc["location_kind"],
                "summary": "Reported by %s. GDELT indexed this news item as a cyber attack. The rough location is the reported country or place, not the attacker's location." % source,
            }
            sources.add(source)
        time.sleep(0.25)
    rows = sorted(incidents.values(), key=lambda r: r["published"], reverse=True)[:MAX_INCIDENTS]
    return rows, sources, latest


def load_history(path):
    try:
        with open(path, "r", encoding="utf-8") as fh:
            data = json.load(fh)
    except (OSError, ValueError):
        return []
    rows = data.get("incidents") if isinstance(data, dict) else data
    return rows if isinstance(rows, list) else []


def merge_history(existing, current):
    by_key = {}
    for row in list(existing) + list(current):
        if not isinstance(row, dict):
            continue
        key = row.get("id") or row.get("source_url")
        if not key:
            continue
        previous = by_key.get(key)
        if previous is None or str(row.get("published") or "") > str(previous.get("published") or ""):
            by_key[key] = row
    rows = sorted(by_key.values(), key=lambda r: str(r.get("published") or ""), reverse=True)
    return rows[:HISTORY_MAX]


def load_reference(root):
    ref = {}
    for name, key in [("mitre-groups.json", "groups"), ("mitre-techniques.json", "techniques"), ("cisa-kev.json", "vulnerabilities"), ("fips-country.json", "fips")]:
        path = os.path.join(root, "data", "security", name)
        with open(path, "r", encoding="utf-8") as fh:
            ref[key] = json.load(fh)
    ref["fips"] = ref["fips"].get("countries", {})
    return ref


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("root", nargs="?", default=".")
    parser.add_argument("--files", type=int, default=96, help="number of 15-minute GDELT files (default 96 = 24 hours)")
    args = parser.parse_args()
    root = os.path.abspath(args.root)
    out_dir = os.path.join(root, "data", "security")
    os.makedirs(out_dir, exist_ok=True)

    ref = load_reference(root)
    incidents, all_sources, latest = build_incidents(max(1, args.files), ref["fips"])
    history_source_rows = list(incidents)
    now = dt.datetime.now(dt.timezone.utc).replace(microsecond=0)
    generated = now.isoformat().replace("+00:00", "Z")
    source_updated = latest.isoformat().replace("+00:00", "Z") if latest else None
    window_hours = 24.0
    cutoff = (latest or now) - dt.timedelta(hours=window_hours)
    current = []
    for row in incidents:
        published = parse_gkg_ts(str(row.get("published") or "").replace("-", "").replace(":", "").replace("T", "").replace("Z", ""))
        if published is None:
            try:
                published = dt.datetime.fromisoformat(str(row.get("published") or "").replace("Z", "+00:00"))
            except ValueError:
                published = None
        if published is not None and published >= cutoff:
            current.append(row)
    if not current:
        current = incidents[:500]
    sources = sorted({r.get("source") for r in current if r.get("source")})
    incidents = current

    countries = {}
    for row in incidents:
        key = row["country_code"] or row["country"]
        countries.setdefault(key, {"country": row["country"], "country_code": row["country_code"], "count": 0, "lat": 0.0, "lon": 0.0})
        countries[key]["count"] += 1
        countries[key]["lat"] += row["lat"]
        countries[key]["lon"] += row["lon"]
    for item in countries.values():
        item["lat"] = round(item["lat"] / item["count"], 4)
        item["lon"] = round(item["lon"] / item["count"], 4)
    country_rows = sorted(countries.values(), key=lambda x: x["count"], reverse=True)

    payload = {
        "generated_at": generated,
        "source_updated_at": source_updated,
        "window_hours": window_hours,
        "status": "ok" if incidents else "no_reports",
        "incidents": incidents,
        "countries": country_rows,
        "stats": {
            "incidents": len(incidents),
            "countries": len(country_rows),
            "sources": len(sources),
            "top_country": country_rows[0]["country"] if country_rows else None,
        },
        "attribution": [
            {"name": "GDELT Project", "url": "https://www.gdeltproject.org/", "note": "Global news index. Free for commercial use with attribution."},
            {"name": "MITRE ATT&CK", "url": "https://attack.mitre.org/", "note": "CC BY 4.0. Groups and techniques."},
            {"name": "CISA KEV", "url": "https://www.cisa.gov/known-exploited-vulnerabilities-catalog", "note": "Public domain. Exploited vulnerabilities."},
        ],
        "notes": [
            "Rough location is the country or place named in the report, not the attacker's location.",
            "News reports are unverified. A report is not proof that an organisation was breached.",
            "No dark-web sites are linked. Source links point to the published news item.",
            "ransomware.live is not used because its disclaimer prohibits commercial reuse without permission.",
        ],
    }
    with open(os.path.join(out_dir, "hacker-incidents.json"), "w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False, separators=(",", ":"))

    history_path = os.path.join(out_dir, "hacker-history.json")
    history_rows = merge_history(load_history(history_path), history_source_rows)
    history_payload = {
        "generated_at": generated,
        "source_updated_at": source_updated,
        "retained": len(history_rows),
        "first_published": history_rows[-1].get("published") if history_rows else None,
        "last_published": history_rows[0].get("published") if history_rows else None,
        "incidents": history_rows,
        "attribution": payload["attribution"],
        "notes": payload["notes"] + [
            "The archive retains reports seen by this tracker; it is not a complete history of every cyber attack.",
        ],
    }
    with open(history_path, "w", encoding="utf-8") as fh:
        json.dump(history_payload, fh, ensure_ascii=False, separators=(",", ":"))

    reference = {
        "generated_at": ref["groups"].get("retrieved_at") or generated,
        "groups": ref["groups"],
        "techniques": ref["techniques"],
        "vulnerabilities": ref["vulnerabilities"],
        "attribution": payload["attribution"],
    }
    with open(os.path.join(out_dir, "hacker-reference.json"), "w", encoding="utf-8") as fh:
        json.dump(reference, fh, ensure_ascii=False, separators=(",", ":"))

    report = {
        "generated_at": generated,
        "source_updated_at": source_updated,
        "window_hours": window_hours,
        "files": args.files,
        "incidents": len(incidents),
        "countries": len(country_rows),
        "sources": len(sources),
        "groups": ref["groups"].get("count"),
        "techniques": ref["techniques"].get("count"),
        "vulnerabilities": ref["vulnerabilities"].get("count"),
        "archive": len(history_rows),
    }
    with open(os.path.join(out_dir, "hacker-tracker-report.json"), "w", encoding="utf-8") as fh:
        json.dump(report, fh, ensure_ascii=False, indent=2)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    sys.exit(main())
