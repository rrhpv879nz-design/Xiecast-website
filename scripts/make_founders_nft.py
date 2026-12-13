#!/usr/bin/env python3
"""Draw the founders set: one crest per founder place, 1 to 100.

Each crest is a gold mirror array in the manner of the Webb telescope's
segments, a brain at the centre of it, a nebula behind, and an emblem for the
part of the site the place stands for. Everything is seeded from the place
number, so place 42 always draws the same picture and no two places match.
Plain SVG, no external assets: it renders anywhere and mints as-is.
"""
import json
import math
import pathlib
import random

OUT = pathlib.Path("nft")
CAP = 100

# accent, glow, ground
PALETTES = [
    ("#ffb224", "#ffd98a", "#0b0906"),   # gold
    ("#f08a3c", "#ffc79a", "#0a0705"),   # copper
    ("#e8c34a", "#fff0b8", "#0b0a05"),   # amber
    ("#9fc3e8", "#d8ecff", "#05070c"),   # ice
    ("#7fd4c1", "#cdf5ea", "#040b0a"),   # sea glass
    ("#c9a0e8", "#eed9ff", "#08050c"),   # violet
    ("#ff8f6b", "#ffd0bd", "#0c0605"),   # ember
    ("#a8d86a", "#e2f7bd", "#060a05"),   # moss
    ("#e0e0e0", "#ffffff", "#060607"),   # steel
    ("#ffcf5c", "#fff3cf", "#0a0805"),   # brass
]

EMBLEMS = {
    "banker": '<circle r="9" fill="none"/><path d="M-9 0h18M0-9v18"/>',
    "turkey": '<path d="M-9 4c0-8 4-13 9-13s9 5 9 13" fill="none"/><path d="M-4 4h8v7h-8z" fill="none"/>',
    "cloud": '<path d="M-10 4a4 4 0 014-4 5 5 0 0110 0 4 4 0 01-1 8h-9a4 4 0 01-4-4z" fill="none"/>',
    "chart": '<path d="M-9 6h18M-6 6V-2M0 6V-6M6 6V0" fill="none"/>',
    "star": '<path d="M0-10l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z" fill="none"/>',
    "tree": '<path d="M0-10v20M0 0l-7-6M0 0l7-6M0 7l-6-5M0 7l6-5" fill="none"/>',
    "lens": '<circle cx="-2" cy="-2" r="7" fill="none"/><path d="M3 3l7 7"/>',
    "wave": '<path d="M-10 0c3-6 7-6 10 0s7 6 10 0" fill="none"/>',
    "ball": '<circle r="9" fill="none"/><path d="M-6-4l6 8 6-8" fill="none"/>',
    "scales": '<path d="M0-9v18M-9-5h18" fill="none"/><path d="M-9-5l-4 6h8zM9-5l-4 6h8z" fill="none"/>',
    "comet": '<circle cx="3" cy="-3" r="5" fill="none"/><path d="M-2 2l-9 9M1 4l-7 8" fill="none"/>',
    "satellite": '<path d="M-9 0h18" fill="none"/><rect x="-3" y="-5" width="6" height="10" fill="none"/>'
                 '<path d="M-9-5v10M9-5v10" fill="none"/>',
}
SUBJECTS = list(EMBLEMS)

BRAIN = [
    (-23, -13, 11), (-27, 1, 12), (-20, 15, 11), (-9, 24, 9), (-9, -25, 10),
    (23, -13, 11), (27, 1, 12), (20, 15, 11), (9, 24, 9), (9, -25, 10),
]


def hexagon(cx, cy, r):
    pts = []
    for k in range(6):
        a = math.radians(60 * k - 30)
        pts.append(f"{cx + r * math.cos(a):.2f},{cy + r * math.sin(a):.2f}")
    return " ".join(pts)


def hex_field(size, limit):
    """A honeycomb of segments, kept inside a circle: the mirror array."""
    out = []
    span = range(-6, 7)
    for q in span:
        for r in span:
            x = size * math.sqrt(3) * (q + r / 2.0)
            y = size * 1.5 * r
            if math.hypot(x, y) <= limit:
                out.append((x, y))
    return out


BRAIN_OUTLINE = (
    "M0-38 C-13-42 -28-34 -31-21 C-39-15 -39-2 -32 4 "
    "C-34 14 -26 23 -14 23 C-7 29 7 29 14 23 C26 23 34 14 32 4 "
    "C39-2 39-15 31-21 C28-34 13-42 0-38 Z"
)
BRAIN_FOLDS = [
    "M0-38 C2-20 2 6 0 24",
    "M-12-30 C-6-26 -4-20 -8-14", "M-22-18 C-16-14 -14-8 -18-2",
    "M-20 6 C-13 8 -10 14 -13 20", "M-12-8 C-6-4 -4 2 -7 8",
    "M12-30 C6-26 4-20 8-14", "M22-18 C16-14 14-8 18-2",
    "M20 6 C13 8 10 14 13 20", "M12-8 C6-4 4 2 7 8",
]


def brain(accent, glow, ground, scale, tilt):
    folds = "".join(f'<path d="{d}"/>' for d in BRAIN_FOLDS)
    return (
        f'<g transform="translate(200 190) rotate({tilt:.1f}) scale({scale:.2f})">'
        f'<path d="{BRAIN_OUTLINE}" fill="{ground}" stroke="{glow}" stroke-width="2.6" '
        f'stroke-linejoin="round"/>'
        f'<g fill="none" stroke="{accent}" stroke-width="1.5" opacity=".85" '
        f'stroke-linecap="round">{folds}</g>'
        f'</g>'
    )


def crest(n):
    accent, glow, ground = PALETTES[(n - 1) % len(PALETTES)]
    subject = SUBJECTS[(n - 1) % len(SUBJECTS)]
    rng = random.Random(n * 7919)

    tilt = rng.uniform(-10, 10)
    brain_scale = rng.uniform(1.55, 1.95)
    brain_tilt = rng.uniform(-6, 6)
    size = rng.uniform(18.0, 21.0)

    nebula = []
    for i in range(3):
        nx, ny = rng.uniform(50, 350), rng.uniform(50, 350)
        nr = rng.uniform(80, 160)
        op = rng.uniform(0.10, 0.24)
        nebula.append(
            f'<circle cx="{nx:.0f}" cy="{ny:.0f}" r="{nr:.0f}" '
            f'fill="url(#neb{n}-{i})" opacity="{op:.2f}"/>'
        )

    cells = hex_field(size, 132)
    hexes = "".join(
        f'<polygon points="{hexagon(x, y, size * 0.94)}" fill="url(#seg{n})" '
        f'stroke="{accent}" stroke-width="1" opacity="{rng.uniform(0.45, 0.9):.2f}"/>'
        for x, y in cells
    )

    spikes = ""
    if n % 3 == 0:
        arms = "".join(
            f'<path d="M0 0L{math.cos(math.radians(a)) * 150:.1f} {math.sin(math.radians(a)) * 150:.1f}" '
            f'stroke="{glow}" stroke-width="{2.2 if i == 0 else 1.1}" opacity="{0.35 if i else 0.5}"/>'
            for i, a in enumerate(range(0, 360, 60))
        )
        spikes = (f'<g transform="translate(200 190)" stroke-linecap="round" '
                  f'filter="url(#soft{n})">{arms}</g>')

    ticks = "".join(
        f'<path d="M200 16v{9 if i % 6 else 16}" transform="rotate({i * 6} 200 200)" '
        f'stroke="{accent}" stroke-width="1" opacity="{0.45 if i % 6 else 0.85}"/>'
        for i in range(60)
    )

    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="400" height="400" role="img" aria-label="XieCast founders crest {n:03d}, {subject}">
  <defs>
    <radialGradient id="sky{n}" cx="50%" cy="42%" r="78%">
      <stop offset="55%" stop-color="#000000" stop-opacity="0"/>
      <stop offset="100%" stop-color="#000000" stop-opacity=".85"/>
    </radialGradient>
    <linearGradient id="seg{n}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="{accent}" stop-opacity=".50"/>
      <stop offset="55%" stop-color="{glow}" stop-opacity=".26"/>
      <stop offset="100%" stop-color="{accent}" stop-opacity=".08"/>
    </linearGradient>
    <radialGradient id="neb{n}-0"><stop offset="0%" stop-color="{accent}" stop-opacity=".9"/><stop offset="100%" stop-color="{accent}" stop-opacity="0"/></radialGradient>
    <radialGradient id="neb{n}-1"><stop offset="0%" stop-color="{glow}" stop-opacity=".85"/><stop offset="100%" stop-color="{glow}" stop-opacity="0"/></radialGradient>
    <radialGradient id="neb{n}-2"><stop offset="0%" stop-color="#ffffff" stop-opacity=".45"/><stop offset="100%" stop-color="#ffffff" stop-opacity="0"/></radialGradient>
    <filter id="soft{n}" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="4"/>
    </filter>
  </defs>

  <rect width="400" height="400" fill="{ground}"/>
  {''.join(nebula)}
  <rect width="400" height="400" fill="url(#sky{n})"/>

  <circle cx="200" cy="200" r="186" fill="none" stroke="{accent}" stroke-width="1" opacity=".30"/>
  {ticks}

  <g transform="translate(200 196) rotate({tilt:.1f})" filter="url(#soft{n})" opacity=".5">{hexes}</g>
  <g transform="translate(200 196) rotate({tilt:.1f})">{hexes}</g>

  {spikes}
  {brain(accent, glow, ground, brain_scale, brain_tilt)}

  <g transform="translate(200 306)" stroke="{glow}" stroke-width="1.9" fill="none"
     stroke-linecap="round" opacity=".95">{EMBLEMS[subject]}</g>

  <text x="200" y="342" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif"
        font-size="16" letter-spacing="7" fill="{glow}">FOUNDER</text>
  <text x="200" y="364" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif"
        font-size="10" letter-spacing="2" fill="{accent}" opacity=".9">N\u00ba {n:03d} OF {CAP} \u00b7 {subject.upper()}</text>
</svg>
'''


def main():
    OUT.mkdir(exist_ok=True)
    manifest = {"cap": CAP, "pieces": []}
    for n in range(1, CAP + 1):
        (OUT / f"{n:03d}.svg").write_text(crest(n))
        manifest["pieces"].append({
            "token": n,
            "file": f"nft/{n:03d}.svg",
            "palette": PALETTES[(n - 1) % len(PALETTES)][0],
            "subject": SUBJECTS[(n - 1) % len(SUBJECTS)],
            "name": f"XieCast Founder #{n:03d} \u2014 {SUBJECTS[(n - 1) % len(SUBJECTS)].title()}",
        })
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print(f"wrote {CAP} crests and nft/manifest.json")


if __name__ == "__main__":
    main()
