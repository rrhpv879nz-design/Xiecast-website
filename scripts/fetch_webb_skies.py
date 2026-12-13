#!/usr/bin/env python3
"""Fetch public Webb photographs to stand behind the founders crests.

NASA/ESA/CSA/STScI release these images for reuse; each one keeps its credit,
which travels into nft/sky/credits.json and onto the page and the token record.
"""
import json
import pathlib
import urllib.parse
import urllib.request

OUT = pathlib.Path("nft/sky")
UA = "XieCast/1.0 (founders crests; xieproton@proton.me)"
API = "https://commons.wikimedia.org/w/api.php"

WANTED = {
    "pillars": "Pillars of Creation Webb NIRCam",
    "deepfield": "Webb First Deep Field SMACS 0723",
    "cliffs": "Carina Nebula Cosmic Cliffs Webb",
    "quintet": "Stephan's Quintet Webb",
    "ring": "Southern Ring Nebula Webb",
    "tarantula": "Tarantula Nebula Webb 30 Doradus",
    "phantom": "Phantom Galaxy M74 Webb",
    "cartwheel": "Cartwheel Galaxy Webb",
    "ringnebula": "Ring Nebula Webb M57",
    "jupiter": "Jupiter Webb NIRCam",
}


def api(params):
    url = API + "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=40) as r:
        return json.loads(r.read().decode())


def find(query):
    hits = api({"action": "query", "format": "json", "list": "search",
                "srsearch": query, "srnamespace": 6, "srlimit": 12})
    titles = [h["title"] for h in hits.get("query", {}).get("search", [])]
    for title in titles:
        low = title.lower()
        if ("webb" in low or "jwst" in low or "nircam" in low) and low.endswith((".jpg", ".jpeg", ".png")):
            return title
    return titles[0] if titles else None


def imageinfo(title):
    d = api({"action": "query", "format": "json", "titles": title,
             "prop": "imageinfo", "iiprop": "url|size|extmetadata", "iiurlwidth": 2400})
    pages = d.get("query", {}).get("pages", {})
    for page in pages.values():
        info = page.get("imageinfo", [{}])[0]
        return info
    return {}


def credit_of(meta):
    def val(key):
        v = meta.get(key, {}).get("value", "")
        return v.replace("<", " <").split(" <")[0].strip()
    return {
        "artist": val("Artist"),
        "credit": val("Credit"),
        "license": val("LicenseShortName"),
        "page": val("DescriptionUrl"),
    }


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    credits = {}
    for slug, query in WANTED.items():
        title = find(query)
        if not title:
            print(f"{slug}: nothing found")
            continue
        info = imageinfo(title)
        thumb = info.get("thumburl")
        if not thumb:
            print(f"{slug}: no thumbnail for {title}")
            continue
        req = urllib.request.Request(thumb, headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=90) as r:
            data = r.read()
        (OUT / f"{slug}.jpg").write_bytes(data)
        credits[slug] = {"title": title, "file": f"nft/sky/{slug}.jpg",
                         "source": thumb, **credit_of(info.get("extmetadata", {}))}
        print(f"{slug}: {title} ({len(data) // 1024} kB)")
    (OUT / "credits.json").write_text(json.dumps(credits, indent=2) + "\n")
    print(f"{len(credits)} skies fetched")


if __name__ == "__main__":
    main()
