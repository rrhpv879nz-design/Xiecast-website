#!/usr/bin/env python3
"""Draw the founders set: one crest per founder place, 1 to 100.

A real Webb photograph stands behind each crest, zoomed into a different
corner of the frame; the XIE brain, drawn as a circuit board, sits over it on
a dark disc; a plate carries the lane mark and the place number, and the
photograph's credit sits under it. Seeded from the place number, so place 42
always draws the same picture.
"""
import argparse
import base64
import html
import io
import json
import pathlib
import random

from xml.sax.saxutils import escape

OUT = pathlib.Path("nft")
CAP = 100

SKIES = ["pillars", "deepfield", "cliffs", "quintet", "ring",
         "tarantula", "phantom", "cartwheel", "ringnebula", "jupiter"]

SKY_NAMES = {
    "pillars": "Pillars of Creation",
    "deepfield": "Webb's First Deep Field",
    "cliffs": "Cosmic Cliffs",
    "quintet": "Stephan's Quintet",
    "ring": "Southern Ring Nebula",
    "tarantula": "Tarantula Nebula",
    "phantom": "Phantom Galaxy",
    "cartwheel": "Cartwheel Galaxy",
    "ringnebula": "Ring Nebula (M57)",
    "jupiter": "Jupiter",
}

EMBLEMS = {
    "rain": '<path d="M-10 2a4 4 0 014-4 5 5 0 0110 0 4 4 0 01-1 8h-9a4 4 0 01-4-4z"/>'
            '<path d="M-6 7l-2 5M0 7l-2 5M6 7l-2 5"/>',
    "sun": '<circle r="5"/><path d="M0-11v3M0 8v3M-11 0h3M8 0h3M-8-8l2 2M6 6l2 2M8-8l-2 2M-6 6l-2 2"/>',
    "storm": '<path d="M-10 0a4 4 0 014-4 5 5 0 0110 0 4 4 0 01-1 8h-9a4 4 0 01-4-4z"/>'
             '<path d="M1 5l-4 6h4l-2 5"/>',
    "horseshoe": '<path d="M-8 9V3a8 8 0 0116 0v6" stroke-width="2.6"/><path d="M-8 9h4M4 9h4"/>',
    "track": '<ellipse rx="11" ry="7"/><ellipse rx="5" ry="2.6"/>',
    "ball": '<circle r="9"/><path d="M0-8l-4 3 1.5 5h5L4-5z"/>',
    "dart": '<path d="M-9 9l9-9M2 2l5-5M7-3l2 2M5-5l4 1"/>',
    "candles": '<path d="M-7-4v8M0-8v9M7-3v7"/><path d="M-10-2h6v5h-6zM-3-6h6v5h-6zM4-1h6v4h-6z"/>',
    "coin": '<circle r="9"/><circle r="4.5"/>',
    "wallet": '<rect x="-9" y="-6" width="18" height="12" rx="2"/><circle cx="5" cy="0" r="1.6"/>',
    "wave": '<path d="M-11 2c3-7 7-7 11 0s8 7 11 0"/><path d="M-11-6c3-6 7-6 11 0s8 6 11 0" opacity=".6"/>',
    "star": '<path d="M0-10l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z"/>',
    "comet": '<circle cx="4" cy="-4" r="4.5"/><path d="M0 0l-9 9M3 2l-7 8"/>',
    "satellite": '<path d="M-10 0h20"/><rect x="-3" y="-5" width="6" height="10"/>'
                 '<path d="M-10-5v10M10-5v10"/>',
    "scales": '<path d="M0-9v18M-9-5h18"/><path d="M-9-5l-4 6h8zM9-5l-4 6h8z"/>',
    "tree": '<path d="M0-10v20M0 0l-7-6M0 0l7-6M0 7l-6-5M0 7l6-5"/>',
    "camera": '<rect x="-9" y="-5" width="18" height="11" rx="2"/><circle r="3.4"/>'
              '<path d="M-3-5l2-3h2l2 3"/>',
    "lens": '<circle cx="-2" cy="-2" r="7"/><path d="M3 3l7 7"/>',
}
SUBJECTS = list(EMBLEMS)

BRAIN_OUTLINE = (
    "M0-38 C-13-42 -28-34 -31-21 C-39-15 -39-2 -32 4 "
    "C-34 14 -26 23 -14 23 C-7 29 7 29 14 23 C26 23 34 14 32 4 "
    "C39-2 39-15 31-21 C28-34 13-42 0-38 Z"
)
BRAIN_TRACES = [
    "M0-30V18",
    "M-4-20H-15V-8H-24", "M-4-6H-13V4H-21", "M-4 8H-12V18H-19",
    "M4-20H15V-8H24", "M4-6H13V4H21", "M4 8H12V18H19",
    "M-4-30H-10V-22", "M4-30H10V-22",
]
BRAIN_PADS = [(-24, -8), (-21, 4), (-19, 18), (24, -8), (21, 4), (19, 18),
              (-10, -22), (10, -22), (0, 18)]


CROPS = {}


def crop_sky(slug, zoom, fx, fy, size=720, quality=82):
    from PIL import Image  # only the artwork needs Pillow; metadata does not
    """Zoom into a different corner of the photograph and inline it as a data URI."""
    key = (slug, round(zoom, 3), round(fx, 3), round(fy, 3))
    if key in CROPS:
        return CROPS[key]
    im = Image.open(OUT / "sky" / f"{slug}.jpg").convert("RGB")
    w, h = im.size
    span = min(w, h) / zoom
    cx, cy = fx * w, fy * h
    left = max(0, min(w - span, cx - span / 2))
    top = max(0, min(h - span, cy - span / 2))
    im = im.crop((int(left), int(top), int(left + span), int(top + span))).resize((size, size), Image.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=quality, optimize=True)
    uri = "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()
    CROPS[key] = uri
    return uri


def short_credit(artist):
    """Reduce the full credit to something that fits, and keep it XML-safe."""
    text = html.unescape(artist or "").split(";")[0]
    if ":" in text:
        text = text.split(":", 1)[1]
    text = " ".join(text.split())
    if not text:
        text = "NASA/ESA/CSA/STScI"
    if len(text) > 52:
        text = text[:51].rstrip(" ,&") + "\u2026"
    return escape(text)


def crest(n, credits):
    sky = SKIES[(n - 1) % len(SKIES)]
    subject = SUBJECTS[(n * 7) % len(SUBJECTS)]
    rng = random.Random(n * 7919)

    zoom = rng.uniform(1.05, 2.3)
    fx, fy = rng.uniform(0.15, 0.85), rng.uniform(0.15, 0.85)
    photo = crop_sky(sky, zoom, fx, fy)
    brain_scale = rng.uniform(1.75, 2.05)
    brain_tilt = rng.uniform(-5, 5)
    credit = short_credit(credits.get(sky, {}).get("artist"))

    ticks = "".join(
        f'<path d="M200 12v{9 if i % 6 else 16}" transform="rotate({i * 6} 200 200)" '
        f'stroke="#ffd98a" stroke-width="1" opacity="{0.30 if i % 6 else 0.65}"/>'
        for i in range(60)
    )

    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="400" height="400" role="img" aria-label="XieCast founders crest {n:03d}, {subject}, {sky}">
  <defs>
    <clipPath id="disc{n}"><circle cx="200" cy="200" r="168"/></clipPath>
    <radialGradient id="vig{n}" cx="50%" cy="45%" r="72%">
      <stop offset="62%" stop-color="#000000" stop-opacity="0"/>
      <stop offset="100%" stop-color="#000000" stop-opacity=".82"/>
    </radialGradient>
    <radialGradient id="behind{n}" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#05040a" stop-opacity=".92"/>
      <stop offset="70%" stop-color="#05040a" stop-opacity=".72"/>
      <stop offset="100%" stop-color="#05040a" stop-opacity="0"/>
    </radialGradient>
    <filter id="soft{n}" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="4"/>
    </filter>
  </defs>

  <rect width="400" height="400" fill="#05040a"/>
  <g clip-path="url(#disc{n})">
    <image href="{photo}" x="32" y="32" width="336" height="336"
           preserveAspectRatio="xMidYMid slice"/>
    <rect width="400" height="400" fill="url(#vig{n})"/>
    <rect width="400" height="400" fill="#05040a" opacity=".12"/>
  </g>

  <circle cx="200" cy="200" r="186" fill="none" stroke="#ffd98a" stroke-width="1" opacity=".35"/>
  {ticks}

  <circle cx="200" cy="182" r="86" fill="url(#behind{n})"/>
  <g transform="translate(200 182) rotate({brain_tilt:.1f}) scale({brain_scale:.2f})">
    <path d="{BRAIN_OUTLINE}" fill="#05040a" stroke="#ffd98a" stroke-width="2.6" stroke-linejoin="round"/>
    <g fill="none" stroke="#ffb224" stroke-width="3.4" opacity=".25" stroke-linejoin="round">
      {''.join(f'<path d="{d}"/>' for d in BRAIN_TRACES)}
    </g>
    <g fill="none" stroke="#ffb224" stroke-width="1.5" stroke-linejoin="round">
      {''.join(f'<path d="{d}"/>' for d in BRAIN_TRACES)}
    </g>
    <g fill="#ffe6b0">
      {''.join(f'<circle cx="{px}" cy="{py}" r="2"/>' for px, py in BRAIN_PADS)}
    </g>
  </g>

  <rect x="52" y="284" width="296" height="104" rx="16" fill="#05040a" opacity=".82"
        stroke="#ffb224" stroke-width="1" stroke-opacity=".4"/>
  <g transform="translate(200 308) scale(1.25)" stroke="#ffe6b0" stroke-width="1.9" fill="none"
     stroke-linecap="round" opacity=".95">{EMBLEMS[subject]}</g>
  <text x="200" y="346" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif"
        font-size="16" letter-spacing="7" fill="#ffe6b0">FOUNDER</text>
  <text x="200" y="364" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif"
        font-size="10" letter-spacing="2" fill="#ffb224" opacity=".92">N\u00ba {n:03d} OF {CAP} \u00b7 {subject.upper()}</text>
  <text x="200" y="379" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif"
        font-size="6.4" letter-spacing="1.4" fill="#ffffff" opacity=".6">{credit}</text>
</svg>
'''


DEFAULT_SITE = "https://rrhpv879nz-design.github.io/Xiecast-website"

DESCRIPTION = (
    "A founder crest of XieCast, from a fixed run of one hundred. The photograph set into the "
    "crest is a real James Webb Space Telescope image, published by NASA, ESA and the Canadian "
    "Space Agency, embedded whole inside the artwork rather than linked. It marks founder "
    "membership of XieCast: weather and hazard information gathered from official sources and "
    "shown with the source named. It is given free to the first hundred founders and is not sold. "
    "It is a keepsake, not an investment, and no value is promised or implied."
)


def metadata(n, credits, site, ipfs_base):
    sky = SKIES[(n - 1) % len(SKIES)]
    credit = credits.get(sky, {})
    subject = SUBJECTS[(n * 7) % len(SUBJECTS)]
    if ipfs_base:
        image = ipfs_base.rstrip("/") + f"/{n:03d}.svg"
    else:
        image = f"{site}/nft/{n:03d}.svg"
    return {
        "name": f"XieCast Founder #{n:03d} \u2014 {subject.title()}",
        "description": DESCRIPTION,
        "image": image,
        "external_url": f"{site}/founders-crests.html",
        "attributes": [
            {"trait_type": "Collection", "value": "XieCast Founders"},
            {"trait_type": "Edition", "value": f"{n} of {CAP}"},
            {"trait_type": "Sky", "value": SKY_NAMES.get(sky, sky)},
            {"trait_type": "Subject", "value": subject.title()},
            {"trait_type": "Telescope", "value": "James Webb Space Telescope"},
            {"trait_type": "Image credit", "value": html.unescape(credit.get("credit") or credit.get("artist") or "")},
            {"trait_type": "Image licence", "value": credit.get("license", "")},
            {"trait_type": "Source", "value": (credit.get("page") or credit.get("source", "")).split("?")[0]},
        ],
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--site", default=DEFAULT_SITE, help="public site root used in metadata links")
    ap.add_argument("--ipfs-base", default="", help="ipfs://<CID> once the crests are pinned")
    ap.add_argument("--metadata-only", action="store_true", help="rewrite the JSON, leave the artwork alone")
    args = ap.parse_args()

    OUT.mkdir(exist_ok=True)
    (OUT / "metadata").mkdir(exist_ok=True)
    credits = json.loads((OUT / "sky" / "credits.json").read_text())
    manifest = {"cap": CAP, "pieces": [], "skies": credits}
    for n in range(1, CAP + 1):
        if not args.metadata_only:
            (OUT / f"{n:03d}.svg").write_text(crest(n, credits))
        manifest["pieces"].append({
            "token": n,
            "file": f"nft/{n:03d}.svg",
            "sky": SKIES[(n - 1) % len(SKIES)],
            "subject": SUBJECTS[(n * 7) % len(SUBJECTS)],
            "name": f"XieCast Founder #{n:03d} \u2014 {SUBJECTS[(n * 7) % len(SUBJECTS)].title()}",
        })
        (OUT / "metadata" / f"{n:03d}.json").write_text(
            json.dumps(metadata(n, credits, args.site, args.ipfs_base), indent=1, ensure_ascii=False) + "\n"
        )
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print(f"wrote {CAP} crests and {CAP} metadata files")


if __name__ == "__main__":
    main()
