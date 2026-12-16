#!/usr/bin/env python3
"""Refresh the MITRE ATT&CK, CISA KEV and FIPS country reference files."""
import argparse
import csv
import datetime as dt
import io
import json
import os
import re
import sys
import urllib.request

UA = {"User-Agent": "XieCast-hacker-tracker/1.0"}
MITRE_URL = "https://raw.githubusercontent.com/mitre-attack/attack-stix-data/master/enterprise-attack/enterprise-attack.json"
KEV_URL = "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json"
FIPS_URL = "https://raw.githubusercontent.com/datasets/country-codes/master/data/country-codes.csv"
FIPS_OVERRIDES = {"UK": "United Kingdom", "US": "United States"}


def fetch(url):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=180) as response:
        return response.read()


def clean(text, limit):
    text = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", text or "")
    text = re.sub(r"\(Citation:[^)]*\)", "", text)
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text[:limit]


def build_mitre(out_dir, retrieved):
    stix = json.loads(fetch(MITRE_URL))
    groups = []
    techniques = []
    for obj in stix.get("objects", []):
        if obj.get("revoked") or obj.get("x_mitre_deprecated"):
            continue
        ext = ""
        url = ""
        for ref in obj.get("external_references", []):
            if ref.get("source_name") == "mitre-attack":
                ext = ref.get("external_id") or ""
                url = ref.get("url") or ""
                break
        if obj.get("type") == "intrusion-set" and ext.startswith("G"):
            groups.append({
                "id": ext,
                "name": obj.get("name") or "",
                "aliases": [a for a in (obj.get("aliases") or obj.get("x_mitre_aliases") or []) if a and a != obj.get("name")],
                "description": clean(obj.get("description"), 360),
                "url": url or ("https://attack.mitre.org/groups/%s/" % ext),
                "created": obj.get("created"),
                "modified": obj.get("modified"),
            })
        elif obj.get("type") == "attack-pattern" and ext.startswith("T"):
            tactics = []
            for phase in obj.get("kill_chain_phases", []):
                if phase.get("kill_chain_name") == "mitre-attack":
                    tactics.append(phase.get("phase_name", "").replace("-", " ").title())
            techniques.append({
                "id": ext,
                "name": obj.get("name") or "",
                "description": clean(obj.get("description"), 320),
                "tactics": tactics,
                "platforms": obj.get("x_mitre_platforms") or [],
                "url": url or ("https://attack.mitre.org/techniques/%s/" % ext.replace(".", "/")),
                "subtechnique": "." in ext,
            })
    groups.sort(key=lambda item: item["name"].lower())
    techniques.sort(key=lambda item: item["id"])
    payloads = [
        ("mitre-groups.json", {"source": "MITRE ATT&CK Enterprise", "source_url": "https://attack.mitre.org/", "licence": "CC BY 4.0", "retrieved_at": retrieved, "count": len(groups), "groups": groups}),
        ("mitre-techniques.json", {"source": "MITRE ATT&CK Enterprise", "source_url": "https://attack.mitre.org/", "licence": "CC BY 4.0", "retrieved_at": retrieved, "count": len(techniques), "techniques": techniques}),
    ]
    for name, payload in payloads:
        with open(os.path.join(out_dir, name), "w", encoding="utf-8") as fh:
            json.dump(payload, fh, ensure_ascii=False, separators=(",", ":"))
        print(name, payload["count"])


def build_kev(out_dir, retrieved):
    kev = json.loads(fetch(KEV_URL))
    rows = []
    for item in kev.get("vulnerabilities", []):
        rows.append({
            "cve": item.get("cveID"),
            "vendor": item.get("vendorProject"),
            "product": item.get("product"),
            "name": item.get("vulnerabilityName"),
            "added": item.get("dateAdded"),
            "due": item.get("dueDate"),
            "description": clean(item.get("shortDescription"), 600),
            "action": clean(item.get("requiredAction"), 400),
            "ransomware": item.get("knownRansomwareCampaignUse") or "Unknown",
            "url": "https://www.cisa.gov/known-exploited-vulnerabilities-catalog",
        })
    rows.sort(key=lambda item: (item.get("added") or "", item.get("cve") or ""), reverse=True)
    payload = {
        "source": "CISA Known Exploited Vulnerabilities Catalog",
        "source_url": "https://www.cisa.gov/known-exploited-vulnerabilities-catalog",
        "licence": "Public domain (US Government work)",
        "catalog_version": kev.get("catalogVersion"),
        "released": kev.get("dateReleased"),
        "retrieved_at": retrieved,
        "count": len(rows),
        "vulnerabilities": rows,
    }
    with open(os.path.join(out_dir, "cisa-kev.json"), "w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False, separators=(",", ":"))
    print("cisa-kev.json", len(rows))


def build_fips(out_dir, retrieved):
    text = fetch(FIPS_URL).decode("utf-8", "replace")
    mapping = {}
    for row in csv.DictReader(io.StringIO(text)):
        fips = (row.get("FIPS") or "").strip()
        name = (row.get("CLDR display name") or row.get("name") or "").strip()
        if fips and name:
            mapping[fips] = FIPS_OVERRIDES.get(fips, name)
    payload = {
        "source": "country-codes dataset (FIPS to country name)",
        "source_url": FIPS_URL,
        "retrieved_at": retrieved,
        "count": len(mapping),
        "countries": mapping,
    }
    with open(os.path.join(out_dir, "fips-country.json"), "w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False, separators=(",", ":"))
    print("fips-country.json", len(mapping))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("root", nargs="?", default=".")
    args = parser.parse_args()
    out_dir = os.path.join(os.path.abspath(args.root), "data", "security")
    os.makedirs(out_dir, exist_ok=True)
    retrieved = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
    build_mitre(out_dir, retrieved)
    build_kev(out_dir, retrieved)
    build_fips(out_dir, retrieved)


if __name__ == "__main__":
    sys.exit(main())
