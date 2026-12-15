#!/usr/bin/env python3
"""Fail if a page loses the language layer or the forced-English flag returns."""
from pathlib import Path
import json
import sys

ROOT = Path(__file__).resolve().parent.parent
LAYER = "i18n/i18n-v2.js"
errors = []

for page in sorted(ROOT.glob("*.html")):
    text = page.read_text(errors="ignore")
    if page.name == "hazards.html":
        if "data-i18n=" not in text or not (ROOT / "i18n" / "hazards.json").exists():
            errors.append("hazards.html lost its native translation layer")
        continue
    if LAYER not in text:
        errors.append(f"{page.name}: does not load {LAYER}")
    if "en_fix_v1" in text:
        errors.append(f"{page.name}: forced-English flag returned")

layer = ROOT / LAYER
if not layer.exists():
    errors.append(f"{LAYER} is missing")
else:
    js = layer.read_text(errors="ignore")
    if "googleFallback" not in js:
        errors.append(f"{LAYER}: Google fallback missing")
    if "xie.lang.en_fix_v1" not in js:
        errors.append(f"{LAYER}: old forced-English flag is not cleared")

hazards = ROOT / "i18n" / "hazards.json"
if hazards.exists():
    try:
        langs = json.loads(hazards.read_text())
        if len(langs) < 13:
            errors.append(f"hazards.json has only {len(langs)} languages")
    except Exception as exc:
        errors.append(f"hazards.json is not valid JSON: {exc}")
else:
    errors.append("i18n/hazards.json is missing")

if errors:
    print("Translation guard failed:")
    for error in errors:
        print(" -", error)
    sys.exit(1)

print(f"Translation guard passed: {len(list(ROOT.glob('*.html')))} pages checked")
