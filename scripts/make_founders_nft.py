#!/usr/bin/env python3
"""Draw the founders set: one crest per founder place, 1 to 100.

Every crest is the site in miniature: a scene behind (the Webb mirror array,
a starfield, rain, sea swell, or a price chart), the XIE brain at the centre,
and an emblem for one of the lanes. Seeded from the place number, so place 42
always draws the same picture and no two places match.
"""
import json
import math
import pathlib
import random

OUT = pathlib.Path("nft")
CAP = 100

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

# The lanes, one mark each.
EMBLEMS = {
    "rain": '<path d="M-10 2a4 4 0 014-4 5 5 0 0110 0 4 4 0 01-1 8h-9a4 4 0 01-4-4z" fill="none"/>'
            '<path d="M-6 7l-2 5M0 7l-2 5M6 7l-2 5" fill="none"/>',
    "sun": '<circle r="5" fill="none"/><path d="M0-11v3M0 8v3M-11 0h3M8 0h3'
           'M-8-8l2 2M6 6l2 2M8-8l-2 2M-6 6l-2 2" fill="none"/>',
    "storm": '<path d="M-10 0a4 4 0 014-4 5 5 0 0110 0 4 4 0 01-1 8h-9a4 4 0 01-4-4z" fill="none"/>'
             '<path d="M1 5l-4 6h4l-2 5" fill="none"/>',
    "horseshoe": '<path d="M-8 9V3a8 8 0 0116 0v6" fill="none" stroke-width="2.6"/>'
                 '<path d="M-8 9h4M4 9h4" fill="none"/>',
    "track": '<ellipse rx="11" ry="7" fill="none"/><ellipse rx="5" ry="2.6" fill="none"/>',
    "ball": '<circle r="9" fill="none"/><path d="M0-8l-4 3 1.5 5h5L4-5z" fill="none"/>',
    "dart": '<path d="M-9 9l9-9M2 2l5-5M7-3l2 2M5-5l4 1" fill="none"/>',
    "candles": '<path d="M-7-4v8M0-8v9M7-3v7" fill="none"/><path d="M-10-2h6v5h-6zM-3-6h6v5h-6zM4-1h6v4h-6z" fill="none"/>',
    "coin": '<circle r="9" fill="none"/><circle r="4.5" fill="none"/>',
    "wallet": '<rect x="-9" y="-6" width="18" height="12" rx="2" fill="none"/><circle cx="5" cy="0" r="1.6" fill="none"/>',
    "wave": '<path d="M-11 2c3-7 7-7 11 0s8 7 11 0" fill="none"/><path d="M-11-6c3-6 7-6 11 0s8 6 11 0" fill="none" opacity=".6"/>',
    "star": '<path d="M0-10l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z" fill="none"/>',
    "comet": '<circle cx="4" cy="-4" r="4.5" fill="none"/><path d="M0 0l-9 9M3 2l-7 8" fill="none"/>',
    "satellite": '<path d="M-10 0h20" fill="none"/><rect x="-3" y="-5" width="6" height="10" fill="none"/>'
                 '<path d="M-10-5v10M10-5v10" fill="none"/>',
    "scales": '<path d="M0-9v18M-9-5h18" fill="none"/><path d="M-9-5l-4 6h8zM9-5l-4 6h8z" fill="none"/>',
    "tree": '<path d="M0-10v20M0 0l-7-6M0 0l7-6M0 7l-6-5M0 7l6-5" fill="none"/>',
    "camera": '<rect x="-9" y="-5" width="18" height="11" rx="2" fill="none"/>'
              '<circle r="3.4" fill="none"/><path d="M-3-5l2-3h2l2 3" fill="none"/>',
    "lens": '<circle cx="-2" cy="-2" r="7" fill="none"/><path d="M3 3l7 7" fill="none"/>',
}
SUBJECTS = list(EMBLEMS)
SCENES = ["galaxies", "mirrors", "nebula", "pillars", "shooting",
          "rain", "chart", "galaxies", "nebula", "sea"]

BRAIN_OUTLINE = (
    "M0-38 C-13-42 -28-34 -31-21 C-39-15 -39-2 -32 4 "
    "C-34 14 -26 23 -14 23 C-7 29 7 29 14 23 C26 23 34 14 32 4 "
    "C39-2 39-15 31-21 C28-34 13-42 0-38 Z"
)
# Circuit traces rather than organic folds: the XIE brain is a board.
BRAIN_TRACES = [
    "M0-30V18",
    "M-4-20H-15V-8H-24", "M-4-6H-13V4H-21", "M-4 8H-12V18H-19",
    "M4-20H15V-8H24", "M4-6H13V4H21", "M4 8H12V18H19",
    "M-4-30H-10V-22", "M4-30H10V-22",
]
BRAIN_PADS = [(-24, -8), (-21, 4), (-19, 18), (24, -8), (21, 4), (19, 18),
              (-10, -22), (10, -22), (0, 18)]


def hexagon(cx, cy, r):
    pts = []
    for k in range(6):
        a = math.radians(60 * k - 30)
        pts.append(f"{cx + r * math.cos(a):.2f},{cy + r * math.sin(a):.2f}")
    return " ".join(pts)


def hex_field(size, limit):
    out = []
    for q in range(-6, 7):
        for r in range(-6, 7):
            x = size * math.sqrt(3) * (q + r / 2.0)
            y = size * 1.5 * r
            if math.hypot(x, y) <= limit:
                out.append((x, y))
    return out


def scene_mirrors(n, rng, accent, glow):
    size = rng.uniform(18.0, 21.0)
    tilt = rng.uniform(-10, 10)
    cells = hex_field(size, 150)
    hexes = "".join(
        f'<polygon points="{hexagon(x, y, size * 0.94)}" fill="url(#seg{n})" '
        f'stroke="{accent}" stroke-width="1" opacity="{rng.uniform(0.45, 0.9):.2f}"/>'
        for x, y in cells
    )
    return (f'<g transform="translate(200 196) rotate({tilt:.1f})" '
            f'filter="url(#soft{n})" opacity=".5">{hexes}</g>'
            f'<g transform="translate(200 196) rotate({tilt:.1f})">{hexes}</g>')


def scene_stars(n, rng, accent, glow):
    dots = "".join(
        f'<circle cx="{rng.uniform(20, 380):.0f}" cy="{rng.uniform(20, 380):.0f}" '
        f'r="{rng.uniform(0.7, 1.9):.1f}" fill="{glow}" opacity="{rng.uniform(0.25, 0.9):.2f}"/>'
        for _ in range(90)
    )
    arms = []
    for _ in range(2):
        cx, cy = rng.uniform(70, 330), rng.uniform(70, 330)
        length = rng.uniform(40, 90)
        for a in range(0, 360, 60):
            arms.append(
                f'<path d="M{cx:.0f} {cy:.0f}L{cx + length * math.cos(math.radians(a)):.0f} '
                f'{cy + length * math.sin(math.radians(a)):.0f}" stroke="{glow}" '
                f'stroke-width="1" opacity=".45"/>'
            )
    return dots + "".join(arms)


def scene_rain(n, rng, accent, glow):
    drops = []
    for _ in range(110):
        x, y = rng.uniform(0, 400), rng.uniform(0, 400)
        length = rng.uniform(10, 26)
        drops.append(
            f'<path d="M{x:.0f} {y:.0f}l{-length * 0.34:.1f} {length:.0f}" '
            f'stroke="{glow}" stroke-width="1" opacity="{rng.uniform(0.12, 0.45):.2f}"/>'
        )
    bands = "".join(
        f'<path d="M0 {y:.0f}q100 {rng.uniform(-18, -4):.0f} 200 0t200 0" '
        f'stroke="{accent}" stroke-width="{rng.uniform(0.8, 1.8):.1f}" fill="none" '
        f'opacity="{rng.uniform(0.12, 0.3):.2f}"/>'
        for y in (70, 120, 300, 350)
    )
    return "".join(drops) + bands


def scene_sea(n, rng, accent, glow):
    waves = []
    for i in range(9):
        y = 60 + i * 36
        amp = rng.uniform(8, 22)
        waves.append(
            f'<path d="M-20 {y:.0f}q55 -{amp:.0f} 110 0t110 0t110 0t110 0" fill="none" '
            f'stroke="{accent}" stroke-width="{rng.uniform(0.8, 1.9):.1f}" '
            f'opacity="{rng.uniform(0.12, 0.34):.2f}"/>'
        )
    return "".join(waves)


def scene_chart(n, rng, accent, glow):
    grid = "".join(
        f'<path d="M0 {y}h400M{x} 0v400" stroke="{accent}" stroke-width=".6" opacity=".12"/>'
        for y in range(40, 400, 40) for x in range(40, 400, 40)
    )
    y, pts = 300.0, []
    for i in range(9):
        x = 20 + i * 45
        y += rng.uniform(-55, 35)
        y = min(340, max(60, y))
        pts.append(f"{x} {y:.0f}")
    line = " ".join(pts)
    return (grid + f'<polyline points="{line}" fill="none" stroke="{glow}" '
                   f'stroke-width="2.4" opacity=".85" filter="url(#soft{n})"/>'
                   f'<polyline points="{line}" fill="none" stroke="{glow}" stroke-width="1.4" opacity=".9"/>')


def scene_galaxies(n, rng, accent, glow):
    """A deep field: spirals, ellipticals and a scatter of stars."""
    out = []
    for i in range(16):
        cx, cy = rng.uniform(10, 390), rng.uniform(10, 390)
        rx = rng.uniform(7, 40)
        ry = rx * rng.uniform(0.22, 0.55)
        rot = rng.uniform(0, 180)
        tint = rng.choice([glow, accent, "#ffffff", "#cfe4ff", "#ffd9a8"])
        out.append(
            f'<g transform="translate({cx:.0f} {cy:.0f}) rotate({rot:.0f})">'
            f'<ellipse rx="{rx:.1f}" ry="{ry:.1f}" fill="url(#core{n})" opacity="{rng.uniform(0.55, 1.0):.2f}"/>'
            f'<ellipse rx="{rx:.1f}" ry="{ry:.1f}" fill="none" stroke="{tint}" '
            f'stroke-width="{rng.uniform(0.5, 1.1):.2f}" opacity="{rng.uniform(0.25, 0.7):.2f}"/>'
            f'<circle r="{rng.uniform(0.8, 2.0):.1f}" fill="#ffffff" opacity=".9"/>'
            f'</g>'
        )
        if i % 5 == 0 and rx > 14:
            out.append(
                f'<g transform="translate({cx:.0f} {cy:.0f}) rotate({rot:.0f})" fill="none" '
                f'stroke="{tint}" stroke-width=".8" opacity=".35">'
                f'<path d="M0 0C{rx * 0.6:.0f} {-ry:.0f} {rx:.0f} {-ry * 0.2:.0f} {rx * 0.8:.0f} 0"/>'
                f'<path d="M0 0C{-rx * 0.6:.0f} {ry:.0f} {-rx:.0f} {ry * 0.2:.0f} {-rx * 0.8:.0f} 0"/></g>'
            )
    out.append("".join(
        f'<circle cx="{rng.uniform(0, 400):.0f}" cy="{rng.uniform(0, 400):.0f}" '
        f'r="{rng.uniform(0.4, 1.3):.1f}" fill="#ffffff" opacity="{rng.uniform(0.2, 0.85):.2f}"/>'
        for _ in range(130)
    ))
    return "".join(out)


def scene_nebula(n, rng, accent, glow):
    """Zoomed in on a cloud: folds of gas, a dark lane, a hot young star."""
    clouds = "".join(
        f'<ellipse cx="{rng.uniform(40, 360):.0f}" cy="{rng.uniform(40, 360):.0f}" '
        f'rx="{rng.uniform(60, 170):.0f}" ry="{rng.uniform(40, 130):.0f}" '
        f'transform="rotate({rng.uniform(0, 180):.0f} 200 200)" '
        f'fill="url(#neb{n}-{i % 3})" opacity="{rng.uniform(0.28, 0.55):.2f}"/>'
        for i in range(7)
    )
    dust = "".join(
        f'<path d="M{rng.uniform(-40, 120):.0f} {rng.uniform(0, 400):.0f}'
        f'q120 {rng.uniform(-90, 90):.0f} 300 {rng.uniform(-60, 60):.0f}" '
        f'fill="none" stroke="#000000" stroke-width="{rng.uniform(6, 22):.0f}" '
        f'opacity="{rng.uniform(0.25, 0.5):.2f}" filter="url(#soft{n})"/>'
        for _ in range(4)
    )
    stars = "".join(
        f'<circle cx="{rng.uniform(0, 400):.0f}" cy="{rng.uniform(0, 400):.0f}" '
        f'r="{rng.uniform(0.5, 1.6):.1f}" fill="#ffffff" opacity="{rng.uniform(0.3, 0.9):.2f}"/>'
        for _ in range(70)
    )
    sx, sy = rng.uniform(120, 280), rng.uniform(110, 260)
    spike = "".join(
        f'<path d="M{sx:.0f} {sy:.0f}L{sx + 34 * math.cos(math.radians(a)):.0f} '
        f'{sy + 34 * math.sin(math.radians(a)):.0f}" stroke="#ffffff" stroke-width=".9" '
        f'opacity=".7"/>'
        for a in range(0, 360, 45)
    )
    hot = (f'<g>{spike}<circle cx="{sx:.0f}" cy="{sy:.0f}" r="2.6" fill="#ffffff"/>'
           f'<circle cx="{sx:.0f}" cy="{sy:.0f}" r="8" fill="url(#core{n})" opacity=".8"/></g>')
    return clouds + dust + stars + hot


def scene_pillars(n, rng, accent, glow):
    """Columns of cold gas standing in the light, the way the famous one is."""
    out = []
    for i in range(3):
        bx = 92 + i * 82 + rng.uniform(-14, 14)
        top = rng.uniform(80, 140)
        w = rng.uniform(26, 42)
        column = (
            f"M{bx - w:.0f} 400 "
            f"C{bx - w * 0.85:.0f} 330 {bx - w * 0.55:.0f} {top + 70:.0f} {bx - w * 0.4:.0f} {top + 26:.0f} "
            f"L{bx:.0f} {top:.0f} "
            f"L{bx + w * 0.4:.0f} {top + 26:.0f} "
            f"C{bx + w * 0.55:.0f} {top + 70:.0f} {bx + w * 0.85:.0f} 330 {bx + w:.0f} 400 Z"
        )
        out.append(f'<path d="{column}" fill="#07060c" opacity=".88"/>')
        out.append(f'<path d="{column}" fill="none" stroke="{glow}" stroke-width="4" '
                   f'opacity=".22" filter="url(#soft{n})"/>')
        out.append(f'<path d="{column}" fill="none" stroke="{glow}" stroke-width="1.3" opacity=".8"/>')
    clouds = "".join(
        f'<ellipse cx="{rng.uniform(30, 370):.0f}" cy="{rng.uniform(30, 370):.0f}" '
        f'rx="{rng.uniform(70, 160):.0f}" ry="{rng.uniform(40, 110):.0f}" '
        f'fill="url(#neb{n}-{i % 2})" opacity="{rng.uniform(0.16, 0.32):.2f}"/>'
        for i in range(4)
    )
    stars = "".join(
        f'<circle cx="{rng.uniform(0, 400):.0f}" cy="{rng.uniform(0, 400):.0f}" '
        f'r="{rng.uniform(0.4, 1.4):.1f}" fill="#ffffff" opacity="{rng.uniform(0.3, 0.9):.2f}"/>'
        for _ in range(90)
    )
    return clouds + stars + "".join(out)


def scene_shooting(n, rng, accent, glow):
    """Black sky, falling stars with their trails."""
    out = []
    for _ in range(4):
        x, y = rng.uniform(40, 360), rng.uniform(30, 220)
        length = rng.uniform(40, 110)
        angle = rng.uniform(150, 210)
        ex, ey = x + length * math.cos(math.radians(angle)), y - length * math.sin(math.radians(angle))
        out.append(
            f'<path d="M{x:.0f} {y:.0f}L{ex:.0f} {ey:.0f}" stroke="{glow}" '
            f'stroke-width="{rng.uniform(1.6, 3.2):.1f}" opacity=".18" filter="url(#soft{n})"/>'
            f'<path d="M{x:.0f} {y:.0f}L{ex:.0f} {ey:.0f}" stroke="#ffffff" '
            f'stroke-width="1" opacity=".8"/>'
            f'<circle cx="{x:.0f}" cy="{y:.0f}" r="2" fill="#ffffff"/>'
        )
    out.append("".join(
        f'<circle cx="{rng.uniform(0, 400):.0f}" cy="{rng.uniform(0, 400):.0f}" '
        f'r="{rng.uniform(0.4, 1.6):.1f}" fill="#ffffff" opacity="{rng.uniform(0.2, 0.9):.2f}"/>'
        for _ in range(150)
    ))
    out.append(f'<ellipse cx="{rng.uniform(60, 340):.0f}" cy="{rng.uniform(250, 370):.0f}" '
               f'rx="40" ry="9" fill="url(#core{n})" opacity=".55"/>')
    return "".join(out)


SCENE_FUNCS = {
    "mirrors": scene_mirrors,
    "stars": scene_stars,
    "rain": scene_rain,
    "sea": scene_sea,
    "chart": scene_chart,
    "galaxies": scene_galaxies,
    "nebula": scene_nebula,
    "pillars": scene_pillars,
    "shooting": scene_shooting,
}


def crest(n):
    accent, glow, ground = PALETTES[(n - 1) % len(PALETTES)]
    scene = SCENES[(n - 1) % len(SCENES)]
    subject = SUBJECTS[(n * 7) % len(SUBJECTS)]
    rng = random.Random(n * 7919)

    brain_scale = rng.uniform(1.85, 2.15)
    brain_tilt = rng.uniform(-6, 6)

    nebula = "".join(
        f'<circle cx="{rng.uniform(50, 350):.0f}" cy="{rng.uniform(50, 350):.0f}" '
        f'r="{rng.uniform(80, 160):.0f}" fill="url(#neb{n}-{i})" '
        f'opacity="{rng.uniform(0.10, 0.22):.2f}"/>'
        for i in range(3)
    )

    ticks = "".join(
        f'<path d="M200 12v{9 if i % 6 else 16}" transform="rotate({i * 6} 200 200)" '
        f'stroke="{accent}" stroke-width="1" opacity="{0.4 if i % 6 else 0.8}"/>'
        for i in range(60)
    )

    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="400" height="400" role="img" aria-label="XieCast founders crest {n:03d}, {scene}, {subject}">
  <defs>
    <clipPath id="disc{n}"><circle cx="200" cy="200" r="168"/></clipPath>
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
    <radialGradient id="core{n}">
      <stop offset="0%" stop-color="#ffffff" stop-opacity=".95"/>
      <stop offset="35%" stop-color="{glow}" stop-opacity=".55"/>
      <stop offset="100%" stop-color="{accent}" stop-opacity="0"/>
    </radialGradient>
    <filter id="soft{n}" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="4"/>
    </filter>
  </defs>

  <rect width="400" height="400" fill="{ground}"/>
  {nebula}
  <rect width="400" height="400" fill="url(#sky{n})"/>

  <g clip-path="url(#disc{n})">{SCENE_FUNCS[scene](n, rng, accent, glow)}</g>

  <circle cx="200" cy="200" r="186" fill="none" stroke="{accent}" stroke-width="1" opacity=".30"/>
  {ticks}

  <g transform="translate(200 182) rotate({brain_tilt:.1f}) scale({brain_scale:.2f})">
    <path d="{BRAIN_OUTLINE}" fill="{ground}" stroke="{glow}" stroke-width="2.6" stroke-linejoin="round"/>
    <g fill="none" stroke="{accent}" stroke-width="3.4" opacity=".22" stroke-linejoin="round">
      {''.join(f'<path d="{d}"/>' for d in BRAIN_TRACES)}
    </g>
    <g fill="none" stroke="{accent}" stroke-width="1.5" stroke-linejoin="round">
      {''.join(f'<path d="{d}"/>' for d in BRAIN_TRACES)}
    </g>
    <g fill="{glow}">
      {''.join(f'<circle cx="{x}" cy="{y}" r="2"/>' for x, y in BRAIN_PADS)}
    </g>
  </g>

  <rect x="58" y="286" width="284" height="98" rx="16" fill="{ground}" opacity=".78"
        stroke="{accent}" stroke-width="1" stroke-opacity=".35"/>
  <g transform="translate(200 310) scale(1.3)" stroke="{glow}" stroke-width="1.9" fill="none"
     stroke-linecap="round" opacity=".95">{EMBLEMS[subject]}</g>

  <text x="200" y="350" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif"
        font-size="16" letter-spacing="7" fill="{glow}">FOUNDER</text>
  <text x="200" y="370" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif"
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
            "scene": SCENES[(n - 1) % len(SCENES)],
            "subject": SUBJECTS[(n * 7) % len(SUBJECTS)],
            "name": f"XieCast Founder #{n:03d} \u2014 {SUBJECTS[(n * 7) % len(SUBJECTS)].title()}",
        })
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print(f"wrote {CAP} crests")


if __name__ == "__main__":
    main()
