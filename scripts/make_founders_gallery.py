#!/usr/bin/env python3
"""Build founders-nft.html from nft/manifest.json, so the captions always
match the crests that were actually drawn."""
import hashlib
import json
import pathlib
from datetime import datetime, timezone

manifest_text = pathlib.Path("nft/manifest.json").read_text()
manifest = json.loads(manifest_text)
digest = hashlib.sha1(manifest_text.encode())
for f in sorted(pathlib.Path("nft").glob("*.svg")):
    digest.update(f.read_bytes())
BUILD = digest.hexdigest()[:8]
DRAWN = datetime.now(timezone.utc).strftime("%d %B %Y, %H:%M UTC")

cards = "\n".join(
    f'''      <figure class="crest">
        <img src="{p["file"]}?v={BUILD}" alt="{p["name"]}" loading="lazy" width="400" height="400">
        <figcaption>N&ordm; {p["token"]:03d} &middot; {p["subject"].title()} &middot; {p["sky"].title()}</figcaption>
      </figure>'''
    for p in manifest["pieces"]
)

def clean_title(title):
    name = title.split(":", 1)[-1]
    for ext in (".jpg", ".jpeg", ".png"):
        if name.lower().endswith(ext):
            name = name[: -len(ext)]
    return name.replace("_", " ").strip()


credit_rows = "\n".join(
    f'      <li><strong>{clean_title(v["title"])}</strong> &mdash; '
    f'{v.get("artist") or "NASA, ESA, CSA, STScI"} &middot; {v.get("license") or "public domain"}'
    f'{" &middot; <a href=\"" + v["source"].split("?")[0] + "\">source</a>" if v.get("source") else ""}</li>'
    for v in manifest.get("skies", {}).values()
)

page = f'''<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>The founders crests — one brain per place | XieCast</title>
<meta name="description" content="One hundred founders crests, drawn once and never repeated: a brain for every place on the founders list.">
<link rel="stylesheet" href="style-v2.css">
<link rel="manifest" href="manifest.webmanifest">
<meta name="theme-color" content="#04060c">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<link rel="icon" href="icon-192.png">
<style>
  .crest-grid {{
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    gap: .8rem;
    margin-top: 1rem;
  }}
  .crest {{ margin: 0; }}
  .crest img {{
    width: 100%; height: auto; display: block;
    border-radius: 10px;
    border: 1px solid rgba(255,178,36,.25);
  }}
  .build-stamp {{
    margin: 0 0 .8rem;
    font-size: .78rem;
    letter-spacing: .08em;
    text-transform: uppercase;
    color: var(--amber);
    opacity: .8;
  }}
  .credit-list {{
    margin: .8rem 0 0;
    padding-left: 1.1rem;
    font-size: .8rem;
    line-height: 1.6;
    color: var(--muted);
  }}
  .credit-list strong {{ color: var(--text, #e8e8ea); font-weight: 500; }}
  .crest figcaption {{
    margin-top: .3rem;
    font-size: .7rem;
    letter-spacing: .06em;
    text-transform: uppercase;
    color: var(--muted);
    text-align: center;
  }}
</style>
</head>
<body>

<header class="site-header">
  <div class="brand">
    <img class="brain-mark" src="icon-192.png" alt="XIE brain logo" width="38" height="38">
    <span class="wordmark">XieCast</span>
  </div>
  <p class="powered">Powered by XIE — Expert Intelligent Engine</p>
</header>

<main class="xs-main">
  <section class="panel">
    <h1>The founders crests</h1>
    <p class="cellbox">One hundred crests, one per place on the founders list. Behind
    each one is a real James Webb photograph &mdash; the Pillars of Creation, the first
    deep field, the Cosmic Cliffs, Stephan's Quintet, the Southern Ring, the Tarantula,
    the Phantom Galaxy, the Cartwheel, the Ring Nebula, Jupiter &mdash; zoomed into a
    different corner of the frame on every place, so no two crests crop the sky the same
    way.</p>
    <p class="cellbox">Over the photograph sits the XIE brain, drawn as a circuit board
    with its traces and solder pads, and below it a plate with the lane mark and the
    place number. Every picture keeps its credit, and the credits are listed under the
    set.</p>
    <p class="cellbox">Below the brain sits the mark of the lane that place stands for:
    rain, sun, storm, horseshoe, track, ball, dart, candles, coin, wallet, wave, star,
    comet, satellite, scales, tree, camera, lens. Ten colourways, and a slight tilt or
    swell on every piece, so no two places draw the same picture.</p>
    <p class="cellbox">Each crest is drawn once, from its place number, and never
    repeated: place <strong>N&ordm; 042</strong> always draws the same picture. Hold one
    and you hold the record that you were early.</p>
    <p class="build-stamp">The real photographs &middot; set drawn {DRAWN} &middot; build {BUILD}</p>
    <p class="cellbox">Nothing here is minted yet. The pictures come first, so the whole
    set can be looked over before a single token exists. The plan is Base, where a mint
    costs pennies rather than pounds, so a free crest stays free.</p>
  </section>

  <section class="panel">
    <h2>The set</h2>
    <div class="crest-grid">
{cards}
    </div>
  </section>

  <section class="panel">
    <h2>Image credits</h2>
    <ul class="credit-list">
{credit_rows}
    </ul>
    <p class="fineprint">These photographs are public domain, released by NASA,
    ESA, CSA and STScI. Each crest keeps its credit on the picture itself, so the
    credit travels with the token.</p>
  </section>
</main>

<script src="weather-chip-v2.js" defer></script>
</body>
</html>
'''
pathlib.Path("founders-crests.html").write_text(page)
pathlib.Path("founders-nft.html").write_text(page)
print("gallery rebuilt from manifest (founders-crests.html + founders-nft.html)")
