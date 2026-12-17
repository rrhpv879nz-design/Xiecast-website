#!/usr/bin/env python3
"""Build a name index from the public-domain General Stud Book volumes."""
import argparse
import json
import re
import urllib.request
from pathlib import Path

BOOKS = [
    ("generalstudbookc01fair", "The General Stud Book, Vol. I", 1834),
    ("generalstudbookc02fair", "The General Stud Book, Vol. II", 1839),
    ("generalstudbookc03fair", "The General Stud Book, Vol. III", 1839),
    ("generalstudbookc04fair", "The General Stud Book, Vol. IV", 1839),
    ("generalstudbook11unkngoog", "The General Stud Book, Vol. XI", 1883),
]
OWNER_WORDS = r"(?:Ld|L|U|D|Lord|Mr|Mrs|Miss|Col|Colonel|Duke|Earl|Capt|Captain|Hon|Lady|Esq|Jlr|JIr|3Ir|Mv)"


def norm(value):
    value = value.replace("\u2019", "'").replace("\u2014", "-").replace("\u2013", "-")
    value = value.replace(" hy ", " by ")
    return re.sub(r"\s+", " ", value).strip()


def clean_name(value):
    value = re.sub(r"\(.*?\)", "", value)
    value = re.sub(r"\b(?:aft|after)\.?\s*$", "", value, flags=re.I)
    value = re.sub(r"\s+" + OWNER_WORDS + r"\s+.*$", "", value)
    value = re.sub(r"^(?:by|out\s+of|got\s+by)\s+", "", value, flags=re.I)
    value = re.sub(r"'sdam\b.*$", "", value, flags=re.I)
    value = value.split(" - ")[0]
    value = value.strip(" .,;:-^\\*_|/")
    value = re.sub(r"\s+", " ", value)
    if len(value) < 2 or len(value) > 50 or not re.match(r"[A-Za-z]", value):
        return ""
    if not re.fullmatch(r"[A-Za-z][A-Za-z0-9' .\-]*", value) or re.search(r"\d", value):
        return ""
    if sum(c.isalpha() for c in value) / len(value) < 0.7:
        return ""
    return value.title().replace("'S", "'s")


def parse(text):
    lines = [norm(line) for line in text.splitlines()]
    heads = []
    for index, line in enumerate(lines):
        if not line or len(line) > 80:
            continue
        if re.fullmatch(r"[A-Z][A-Z0-9' .\-()&,]{2,80}", line):
            window = " ".join(lines[index + 1:index + 8])
            if re.search(r"\b(Bred\s+by|got\s+by|her\s+dam|out\s+of)\b", window, re.I):
                heads.append(index)

    rows = []
    for position, start in enumerate(heads):
        end = heads[position + 1] if position + 1 < len(heads) else min(len(lines), start + 80)
        heading = lines[start].strip().rstrip(",").strip()
        if re.fullmatch(r"[IVXLCDM]+", heading) or re.fullmatch(r"\d+", heading):
            continue
        block = " ".join(lines[start + 1:end])
        sire = dam = ""
        match = re.search(
            r"\bgot\s+by\s+([A-Z][A-Za-z0-9'\- ]{1,50}?)(?=,|\.|;|\s+out\s+of|\s+her\s+dam|\s+grandam|\s+dam\b|$)",
            block, re.I)
        if match:
            sire = clean_name(match.group(1))
        match = re.search(
            r"\bout\s+of\s+([A-Z][A-Za-z0-9'\- ]{1,50}?)(?=,|\.|;|\s+by\b|\s+grandam|\s+dam\b|$)",
            block, re.I)
        if match:
            dam = clean_name(match.group(1))
        if not dam:
            match = re.search(
                r"\bher\s+dam,?\s+(?:by\s+)?([A-Z][A-Za-z0-9'\- ]{1,50}?)(?=,|\.|;|\s+by\b|$)",
                block, re.I)
            if match:
                dam = clean_name(match.group(1))
        name = clean_name(heading)
        if name and (sire or dam):
            rows.append([name, sire, dam, None])

        previous_sire = ""
        for line in lines[start + 1:end]:
            match = re.match(
                r"^(1[6-9]\d{2}|20\d{2})\s+(?:b|br|ch|bl|gr|ro|bay|chestnut|black|grey|gray|brown|dun|roan)\.?\s*[cf]\.?\s+(.+)$",
                line, re.I)
            if not match:
                continue
            foal_year = int(match.group(1))
            rest = match.group(2)
            match = re.match(r"(.+?)[,;]?\s+(?:by|hy)\s+(.+)$", rest, re.I)
            if not match:
                continue
            foal = clean_name(match.group(1))
            sire_match = re.match(
                r"([A-Z][A-Za-z0-9'\- ]{1,50}?)(?=,|\.|;|\s+" + OWNER_WORDS + r"\b|$)",
                match.group(2))
            foal_sire = clean_name(sire_match.group(1)) if sire_match else ""
            if not foal_sire or foal_sire.lower() == "ditto":
                foal_sire = previous_sire
            else:
                previous_sire = foal_sire
            if foal and foal_sire and name:
                rows.append([foal, foal_sire, name, foal_year])

    seen = set()
    unique = []
    for row in rows:
        key = (row[0].lower(), row[1].lower(), row[2].lower())
        if key not in seen:
            seen.add(key)
            unique.append(row)
    return unique


def read_book(book_id, text_dir):
    local = Path(text_dir) / f"{book_id}.txt"
    if local.exists():
        return local.read_text(encoding="utf-8", errors="replace")
    url = f"https://archive.org/download/{book_id}/{book_id}_djvu.txt"
    with urllib.request.urlopen(url, timeout=90) as response:
        return response.read().decode("utf-8", errors="replace")


def confidence(name, sire, dam):
    """OCR text cannot be a certificate. Flag names the scan may have broken."""
    def suspect(value):
        if not value:
            return False
        letters = re.sub(r"[^A-Za-z]", "", value)
        if not letters or not re.search(r"[aeiouy]", letters, re.I):
            return True
        return bool(re.search(r"(.)\1{2,}", letters)) or len(letters) > 24
    if any(suspect(v) for v in (name, sire, dam)):
        return "ocr_low"
    return "ocr_named"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("site_root", nargs="?", default=".")
    parser.add_argument("--text-dir", default="/tmp")
    args = parser.parse_args()
    root = Path(args.site_root)
    all_rows = []
    books = []
    for book_id, title, year in BOOKS:
        rows = parse(read_book(book_id, args.text_dir))
        all_rows.extend([row + [book_id, confidence(*row[:3])] for row in rows])
        books.append({"id": book_id, "title": title, "year": year, "entries": len(rows)})
        print(f"{book_id}: {len(rows)} entries")
    seen = set()
    horses = []
    for row in all_rows:
        key = (row[0].lower(), row[1].lower(), row[2].lower())
        if key not in seen:
            seen.add(key)
            horses.append(row)
    horses.sort(key=lambda row: row[0].lower())
    payload = {
        "schema": 2,
        "kind": "sports-signal-horse-pedigrees",
        "source": "The General Stud Book, Vols. I-IV (1834-1839) and Vol. XI (1883), Internet Archive",
        "licence": "Public domain",
        "coverage": {"books": len(books), "from": "earliest accounts", "to": 1883},
        "counts": {
            "horses": len(horses),
            "sires": len({row[1] for row in horses if row[1]}),
            "dams": len({row[2] for row in horses if row[2]}),
            "lines": len(horses),
            "ocr_named": sum(1 for row in horses if row[5] == "ocr_named"),
            "ocr_low": sum(1 for row in horses if row[5] == "ocr_low"),
            "with_year": sum(1 for row in horses if row[3]),
        },
        "columns": ["name", "sire", "dam", "year", "book", "confidence"],
        "books": books,
        "horses": horses,
    }
    out = root / "data" / "sports" / "horse-pedigree-index.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(payload, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"wrote {out} ({out.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
