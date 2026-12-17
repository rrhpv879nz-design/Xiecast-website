#!/usr/bin/env python3
"""Collect race winners and published breeding from Wikipedia race pages.

Wikipedia prose and tables are CC BY-SA 4.0.  This script stores the race
facts and the page URL, not article prose.  Each row can be checked against the
linked page.  Missing sire/dam stays blank; nothing is inferred.
"""
from __future__ import annotations

import datetime as dt
import html
import json
import re
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "sports" / "wiki-race-winners.json"
UA = {"User-Agent": "XieCast racing research (hello@xiecast.com)"}
API = "https://en.wikipedia.org/w/api.php"

RACES = [
    ("horse", "2000 Guineas Stakes"),
    ("horse", "1000 Guineas Stakes"),
    ("horse", "Epsom Derby"),
    ("horse", "Epsom Oaks"),
    ("horse", "St Leger Stakes"),
    ("horse", "King George VI and Queen Elizabeth Stakes"),
    ("horse", "Champion Stakes"),
    ("horse", "International Stakes"),
    ("horse", "Eclipse Stakes"),
    ("horse", "Prince of Wales's Stakes"),
    ("horse", "Ascot Gold Cup"),
    ("horse", "Sussex Stakes"),
    ("horse", "Lockinge Stakes"),
    ("horse", "Queen Elizabeth II Stakes"),
    ("horse", "Dewhurst Stakes"),
    ("horse", "July Cup"),
    ("horse", "Nunthorpe Stakes"),
    ("horse", "Coronation Cup"),
    ("horse", "Irish Derby"),
    ("horse", "Irish Champion Stakes"),
    ("horse", "Tattersalls Gold Cup"),
    ("horse", "Irish 2,000 Guineas"),
    ("horse", "Irish 1,000 Guineas"),
    ("horse", "Irish Oaks"),
    ("horse", "Irish St. Leger"),
    ("horse", "Cheltenham Gold Cup"),
    ("horse", "Grand National"),
    ("horse", "Champion Hurdle"),
    ("horse", "Queen Mother Champion Chase"),
    ("horse", "Stayers' Hurdle"),
    ("horse", "Festival Trophy Chase"),
    ("horse", "Supreme Novices' Hurdle"),
    ("horse", "Arkle Challenge Trophy"),
    ("horse", "Triumph Hurdle"),
    ("horse", "King George VI Chase"),
    ("horse", "Lancashire Chase"),
    ("horse", "Tingle Creek Chase"),
    ("horse", "Fighting Fifth Hurdle"),
    ("horse", "Long Walk Hurdle"),
    ("horse", "Aintree Bowl"),
    ("horse", "Irish Champion Hurdle"),
    ("horse", "Morgiana Hurdle"),
    ("horse", "John Durkan Memorial Punchestown Chase"),
    ("horse", "Hatton's Grace Hurdle"),
    ("horse", "Drinmore Novice Chase"),
    ("horse", "BetVictor Champion Chase"),
    ("horse", "Racing Post Novice Chase"),
    ("horse", "Royal Bond Novice Hurdle"),
    ("horse", "Hilly Way Chase"),
    ("horse", "Clonmel Oil Chase"),
    ("greyhound", "English Greyhound Derby"),
    ("greyhound", "Irish Greyhound Derby"),
    ("greyhound", "Welsh Greyhound Derby"),
    ("greyhound", "Scottish Greyhound Derby"),
    ("greyhound", "Golden Jacket"),
    ("greyhound", "Cesarewitch (English greyhound race)"),
    ("greyhound", "St Leger (English greyhound race)"),
    ("greyhound", "English Puppy Derby"),
    ("greyhound", "All England Cup"),
    ("greyhound", "Arc (greyhounds)"),
    ("greyhound", "Birmingham Cup"),
    ("greyhound", "Blue Riband (greyhounds)"),
    ("greyhound", "Brighton Belle (greyhounds)"),
    ("greyhound", "British Bred Produce Stakes"),
    ("greyhound", "Champion Hurdle (greyhounds)"),
    ("greyhound", "Champion Stakes (English greyhound race)"),
    ("greyhound", "Classic (greyhounds)"),
    ("greyhound", "Coronation Cup (greyhounds)"),
    ("greyhound", "East Anglian Derby (greyhounds)"),
    ("greyhound", "Eclipse (greyhounds)"),
    ("greyhound", "Essex Vase"),
    ("greyhound", "Gold Collar"),
    ("greyhound", "Golden Crest"),
    ("greyhound", "Golden Sprint"),
    ("greyhound", "Grand National (English greyhound race)"),
    ("greyhound", "Guineas (greyhounds)"),
    ("greyhound", "Gymcrack"),
    ("greyhound", "Hunt Cup"),
    ("greyhound", "Juvenile (greyhounds)"),
    ("greyhound", "Kent Derby"),
    ("greyhound", "Kent St Leger"),
    ("greyhound", "Laurels (English greyhound race)"),
    ("greyhound", "Midland Flat"),
    ("greyhound", "Monmore Puppy Derby"),
    ("greyhound", "National Sprint (greyhounds)"),
    ("greyhound", "Northern Flat"),
    ("greyhound", "Oaks (English greyhound race)"),
    ("greyhound", "Olympic (greyhounds)"),
    ("greyhound", "Pall Mall Stakes"),
    ("greyhound", "Puppy Classic"),
    ("greyhound", "Regency (greyhounds)"),
    ("greyhound", "Romford Puppy Cup"),
    ("greyhound", "Scurry Gold Cup"),
    ("greyhound", "Select Stakes (English greyhound race)"),
    ("greyhound", "Silver Salver"),
    ("greyhound", "Springbok (greyhounds)"),
    ("greyhound", "Steel City Cup"),
    ("greyhound", "Stewards' Cup (greyhounds)"),
    ("greyhound", "Sussex Cup"),
    ("greyhound", "Test (greyhound competition)"),
    ("greyhound", "The Cambridgeshire"),
    ("greyhound", "The International (greyhounds)"),
    ("greyhound", "TV Trophy (greyhounds)"),
    ("greyhound", "Two Year Old Produce Stakes"),
    ("greyhound", "Yorkshire St Leger"),
    ("greyhound", "Cesarewitch (Irish greyhound race)"),
    ("greyhound", "Cox Cup"),
    ("greyhound", "Dundalk International"),
    ("greyhound", "Grand National (Irish greyhound race)"),
    ("greyhound", "Irish Sprint Cup"),
    ("greyhound", "Juvenile Classic"),
    ("greyhound", "Kirby Memorial Stakes"),
    ("greyhound", "Laurels (Irish greyhound race)"),
    ("greyhound", "McAlevey Gold Cup"),
    ("greyhound", "McCalmont Cup"),
    ("greyhound", "National Produce Stakes"),
    ("greyhound", "Oaks (Irish greyhound race)"),
    ("greyhound", "Race of Champions (Irish greyhounds)"),
    ("greyhound", "St Leger (Irish greyhound race)"),
    ("greyhound", "Select Stakes (Irish greyhound race)"),
    ("greyhound", "Tipperary Cup"),
    ("greyhound", "Trigo Cup"),
]


RACE_LABELS = {
    "International Stakes": "Juddmonte International Stakes",
    "Eclipse Stakes": "Coral-Eclipse Stakes",
    "Festival Trophy Chase": "Ryanair Chase",
    "Lancashire Chase": "Betfair Chase",
    "John Durkan Memorial Punchestown Chase": "John Durkan Memorial Chase",
}

HEADER_ALIASES = {
    "year": ("year",),
    "winner": ("winner", "winning greyhound", "horse", "winning horse"),
    "sire": ("sire", "father"),
    "dam": ("dam", "mother"),
    "breeding": ("breeding", "pedigree"),
    "trainer": ("trainer",),
    "owner": ("owner",),
    "jockey": ("jockey",),
    "breeder": ("breeder",),
    "time": ("time", "winning time"),
    "sp": ("sp", "starting price"),
}


def fetch_wikitext(title: str) -> str:
    query = urllib.parse.urlencode({
        "action": "parse",
        "page": title,
        "prop": "wikitext",
        "format": "json",
        "formatversion": "2",
    })
    request = urllib.request.Request(f"{API}?{query}", headers=UA)
    for attempt in range(4):
        try:
            with urllib.request.urlopen(request, timeout=45) as response:
                payload = json.load(response)
            break
        except urllib.error.HTTPError as exc:
            if exc.code != 429 or attempt == 3:
                raise
            time.sleep(5 * (attempt + 1))
    if "parse" not in payload:
        raise RuntimeError(payload.get("error", {}).get("info", "page not found"))
    return payload["parse"]["wikitext"]


def strip_templates(text: str) -> str:
    previous = None
    while previous != text:
        previous = text
        text = re.sub(r"\{\{[^{}]*\}\}", "", text)
    return text


def clean(text: str) -> str:
    text = re.sub(r"\{\{flag(?:\s+(?:icon|athlete))?\|\[\[([^|\]]+)\|([^\]]+)\]\][^}]*\}\}", r"\2", text, flags=re.I)
    text = re.sub(r"\{\{flag(?:\s+(?:icon|athlete))?\|\[\[([^\]]+)\]\][^}]*\}\}", r"\1", text, flags=re.I)
    text = re.sub(r"\{\{sortname\|([^|}]+)\|([^|}]+)(?:\|[^}]*)?\}\}", r"\1 \2", text, flags=re.I)
    text = re.sub(r"<ref[^>]*/>", "", text, flags=re.I)
    text = re.sub(r"<ref[^>]*>.*?</ref>", "", text, flags=re.I | re.S)
    text = strip_templates(text)
    text = re.sub(r"\[\[([^|\]]+)\|([^\]]+)\]\]", r"\2", text)
    text = re.sub(r"\[\[([^\]]+)\]\]", r"\1", text)
    text = re.sub(r"''+", "", text)
    text = re.sub(r"<[^>]+>", "", text)
    text = text.replace("[[", "").replace("]]", "")
    text = re.sub(r"\b(?:alt|access-date|archive-date|archive-url|url|title|work|publisher|date|page|pages|isbn|ref|name|last|first)\s*=\s*[^|}]*", "", text, flags=re.I)
    text = text.replace("{{", "").replace("}}", "")
    text = html.unescape(text)
    text = text.replace("&nbsp;", " ")
    return re.sub(r"\s+", " ", text).strip(" |!-")


BAD_RESULT = re.compile(
    r"\b(?:cancelled|canceled|not run|no race|no races held|not held|abandoned|walkover|no winner|covid|pandemic)\b",
    re.I,
)


def usable_winner(value: str) -> bool:
    value = str(value or "").strip()
    return bool(value and 2 <= len(value) <= 80 and "=" not in value and "{{" not in value
                and "}}" not in value and not BAD_RESULT.search(value))


def table_blocks(text: str):
    start = 0
    while True:
        start = text.find("{|", start)
        if start < 0:
            break
        end = text.find("|}", start)
        if end < 0:
            break
        yield text[start:end + 2]
        start = end + 2
    start = 0
    while True:
        start = text.find("{{alternating rows table", start)
        if start < 0:
            return
        end = text.find("\n==", start)
        if end < 0:
            end = len(text)
        yield "{|" + text[start:end] + "\n|}"
        start = end


def row_cells(row: str) -> list[str]:
    cells = []
    for line in row.splitlines():
        line = line.strip()
        if not line or line.startswith("|-") or line.startswith("{|") or line.startswith("|}"):
            continue
        if line.startswith("!") or line.startswith("|"):
            line = line[1:]
            for part in line.split("||"):
                part = part.strip()
                if part.startswith("|"):
                    part = part[1:]
                if "|" in part and not part.lstrip().startswith(("{{", "[[")):
                    # Drop cell attributes such as width=...|value.
                    part = part.split("|")[-1]
                cells.append(clean(part))
    return cells


def parse_table(table: str) -> tuple[list[str], list[list[str]]]:
    rows = [row_cells(row) for row in re.split(r"\n\|-", table)]
    rows = [row for row in rows if row]
    if not rows:
        return [], []
    header_index = 0
    for index, row in enumerate(rows):
        if any(cell.strip().lower() == "year" for cell in row):
            header_index = index
            break
    header = rows[header_index]
    body = rows[header_index + 1:]
    return header, body


def column_map(header: list[str]) -> dict[str, int]:
    result = {}
    for index, name in enumerate(header):
        lower = name.lower().strip()
        for key, aliases in HEADER_ALIASES.items():
            if any(alias == lower or alias in lower for alias in aliases):
                result.setdefault(key, index)
    return result


def split_breeding(value: str) -> tuple[str, str]:
    value = clean(value)
    for separator in ("–", "—", " - ", " – "):
        if separator in value:
            sire, dam = value.split(separator, 1)
            return clean(sire), clean(dam)
    return "", ""


def parse_race(kind: str, title: str) -> dict:
    text = fetch_wikitext(title)
    candidates = []
    for table in table_blocks(text):
        header, body = parse_table(table)
        columns = column_map(header)
        if "year" not in columns or "winner" not in columns:
            continue
        parsed = []
        for cells in body:
            if len(cells) <= max(columns["year"], columns["winner"]):
                continue
            year = re.search(r"\b(1[6-9]\d{2}|20\d{2})\b", cells[columns["year"]])
            if not year:
                continue
            winner = cells[columns["winner"]]
            if not usable_winner(winner):
                continue
            row = {"year": int(year.group(1)), "winner": winner}
            for key in ("sire", "dam", "trainer", "owner", "jockey", "breeder", "time", "sp"):
                if key in columns and columns[key] < len(cells):
                    row[key] = cells[columns[key]]
            if "breeding" in columns and columns["breeding"] < len(cells):
                sire, dam = split_breeding(cells[columns["breeding"]])
                row["sire"] = row.get("sire") or sire
                row["dam"] = row.get("dam") or dam
            if row.get("sire") or row.get("dam"):
                row["bloodline_source"] = "published on the race table"
            parsed.append(row)
        if parsed:
            candidates.append((len(parsed), header, parsed))
    if not candidates:
        rows = []
        for block in re.findall(r"\{\{Jockey colours row(.*?)\}\}", text, re.S | re.I):
            year = re.search(r"\|\s*year\s*=\s*(\d{4})", block)
            winner = re.search(r"\|\s*caption1\s*=\s*(.*?)(?=\n\||\n\}\})", block, re.S)
            if not year or not winner:
                continue
            value = clean(winner.group(1))
            if usable_winner(value):
                rows.append({"year": int(year.group(1)), "winner": value})
        if rows:
            unique = {}
            for row in rows:
                unique.setdefault((row["year"], row["winner"]), row)
            rows = sorted(unique.values(), key=lambda row: row["year"], reverse=True)
            return {
                "name": title,
                "kind": kind,
                "page_url": "https://en.wikipedia.org/wiki/" + urllib.parse.quote(title.replace(" ", "_")),
                "columns": ["Year", "Winner"],
                "rows": rows,
            }
        return {"name": title, "kind": kind, "page_url": "https://en.wikipedia.org/wiki/" + urllib.parse.quote(title.replace(" ", "_")), "rows": [], "error": "no winner table with a year and winner column found"}
    candidates.sort(key=lambda item: item[0], reverse=True)
    _, header, rows = candidates[0]
    unique = {}
    for row in rows:
        unique.setdefault((row["year"], row["winner"]), row)
    rows = list(unique.values())
    rows.sort(key=lambda row: row["year"], reverse=True)
    return {
        "name": title,
        "kind": kind,
        "page_url": "https://en.wikipedia.org/wiki/" + urllib.parse.quote(title.replace(" ", "_")),
        "columns": header,
        "rows": rows,
    }


def fetch_page_contents(titles: list[str]) -> dict[str, dict]:
    pages: dict[str, dict] = {}
    unique = sorted({title for title in titles if title})
    for start in range(0, len(unique), 50):
        batch = unique[start:start + 50]
        query = urllib.parse.urlencode({
            "action": "query",
            "prop": "revisions",
            "rvprop": "content",
            "rvslots": "main",
            "titles": "|".join(batch),
            "redirects": "1",
            "format": "json",
            "formatversion": "2",
        })
        request = urllib.request.Request(f"{API}?{query}", headers=UA)
        for attempt in range(4):
            try:
                with urllib.request.urlopen(request, timeout=60) as response:
                    payload = json.load(response)
                break
            except urllib.error.HTTPError as exc:
                if exc.code != 429 or attempt == 3:
                    raise
                time.sleep(5 * (attempt + 1))
        for page in payload.get("query", {}).get("pages", []):
            title = page.get("title") or ""
            content = ""
            revisions = page.get("revisions") or []
            if revisions:
                content = revisions[0].get("slots", {}).get("main", {}).get("content", "")
            if title and content:
                pages[title.lower()] = {"title": title, "content": content}
    return pages


def infobox_value(content: str, field: str) -> str:
    match = re.search(r"\|\s*" + re.escape(field) + r"\s*=\s*(.*?)(?=\s*\||\n\}\})", content, re.I | re.S)
    return clean(match.group(1)) if match else ""


def enrich_bloodlines(races: list[dict]) -> int:
    wanted = []
    for race in races:
        for row in race.get("rows", []):
            if not row.get("sire") and not row.get("dam") and row.get("winner"):
                wanted.append(row["winner"])
    pages = fetch_page_contents(wanted)
    enriched = 0
    for race in races:
        for row in race.get("rows", []):
            if row.get("sire") or row.get("dam"):
                continue
            page = pages.get(str(row.get("winner", "")).lower())
            if not page:
                continue
            sire = infobox_value(page["content"], "sire")
            dam = infobox_value(page["content"], "dam")
            foaled = infobox_value(page["content"], "foaled")
            if sire or dam:
                row["sire"] = sire
                row["dam"] = dam
                if foaled:
                    row["foaled"] = foaled
                row["winner_url"] = "https://en.wikipedia.org/wiki/" + urllib.parse.quote(page["title"].replace(" ", "_"))
                row["bloodline_source"] = "Wikipedia infobox"
                enriched += 1
    return enriched


def main() -> int:
    races = []
    errors = []
    for kind, title in RACES:
        try:
            race = parse_race(kind, title)
            race["name"] = RACE_LABELS.get(title, race.get("name", title))
            races.append(race)
            print(f"{title}: {len(race.get('rows', []))} rows")
            time.sleep(0.25)
        except Exception as exc:
            errors.append(f"{title}: {exc}")
            print(f"{title}: ERROR {exc}")
    enriched = enrich_bloodlines(races)
    all_rows = [row for race in races for row in race.get("rows", [])]
    bloodline_rows = [row for row in all_rows if row.get("sire") or row.get("dam")]
    payload = {
        "schema": 1,
        "kind": "sports-wikipedia-race-winners",
        "generated_utc": dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        "source": "English Wikipedia race pages",
        "source_api": API,
        "licence": "CC BY-SA 4.0",
        "attribution": "Race facts extracted from English Wikipedia race pages. Each race object links to its source page. Wikipedia text is CC BY-SA 4.0; this file stores facts and links, not article prose.",
        "note": "A blank sire or dam means the source page did not publish it. No parent, date or winner is inferred.",
        "counts": {
            "races": len(races),
            "rows": len(all_rows),
            "rows_with_sire_or_dam": len(bloodline_rows),
            "bloodlines_enriched_from_infobox": enriched,
            "horse_rows": sum(len(race.get("rows", [])) for race in races if race.get("kind") == "horse"),
            "greyhound_rows": sum(len(race.get("rows", [])) for race in races if race.get("kind") == "greyhound"),
        },
        "races": races,
        "errors": errors,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n")
    print(f"wrote {OUT}: {payload['counts']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
