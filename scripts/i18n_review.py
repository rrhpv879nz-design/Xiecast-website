#!/usr/bin/env python3
"""Machine review of every translated string: no human, four checks.

  missing   a key in English that the language does not have
  stray     a key the language has that English does not
  blank     an empty value
  untranslated  identical to English when it should not be
  glossary  a racing word that does not match the agreed term
  length    a value that grew or shrank beyond belief

Exit code 1 if anything is flagged, so it can gate a commit.
"""
import json, sys, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent / "i18n"
KEEP = {"brand"}
# Words a language legitimately borrows from English, and scripts that are
# naturally shorter in characters than Latin ones.
LOANWORDS = {"de": {"trainer", "jockey"}, "fr": {"jockey"}, "nl": {"trainer", "jockey"}}
COMPACT = {"zh", "ja", "ko"}


def main():
    english = json.load(open(ROOT / "en.json"))
    glossary = json.load(open(ROOT / "glossary.json"))["terms"]
    register = json.load(open(ROOT / "languages.json"))["languages"]
    ready = [l["code"] for l in register if l.get("ready") and l["code"] != "en"]
    problems = 0
    for code in sorted(ready):
        table = json.load(open(ROOT / f"{code}.json"))
        flags = []
        for key in english:
            if key not in table:
                flags.append(f"missing {key}")
        for key in table:
            if key not in english:
                flags.append(f"stray {key}")
        for key, value in table.items():
            if key in KEEP or key not in english:
                continue
            if not str(value).strip():
                flags.append(f"blank {key}")
            elif (value == english[key] and len(english[key]) > 3
                  and key not in LOANWORDS.get(code, set())):
                flags.append(f"untranslated {key}")
            ratio = len(str(value)) / max(len(str(english[key])), 1)
            floor = 0.15 if code in COMPACT else 0.35
            if ratio > 4.0 or ratio < floor:
                flags.append(f"length {key} {ratio:.2f}x")
            if key in glossary:
                want = glossary[key].get(code)
                if want and want not in str(value):
                    flags.append(f"glossary {key}: expected '{want}' got '{value}'")
        print(f"{code}: {'ok' if not flags else str(len(flags)) + ' flagged'}")
        for flag in flags:
            print(f"   {flag}")
        problems += len(flags)
    print(f"\n{len(ready)} languages reviewed, {problems} flags")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
