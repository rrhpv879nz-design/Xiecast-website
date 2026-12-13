"""Write ERC-721 metadata for the hundred founder crests.

Standard token metadata, one JSON per piece, so any marketplace or minting
platform can read the collection without a bespoke contract:

    nft/metadata/001.json   -> name, description, image, attributes

The image field points at the crest on the public site. Change SITE below when
the domain moves; the rest is generated from the manifest so the numbers can
never drift from the artwork.
"""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = ROOT / "nft" / "manifest.json"
OUT = ROOT / "nft" / "metadata"
SITE = "https://rrhpv879nz-design.github.io/Xiecast-website"

SKY_NAMES = {
    "pillars": "Pillars of Creation",
    "deepfield": "Webb Deep Field",
    "cliffs": "Cosmic Cliffs",
    "quintet": "Stephan's Quintet",
    "carina": "Carina Nebula",
    "tarantula": "Tarantula Nebula",
    "ring": "Southern Ring Nebula",
    "jupiter": "Jupiter and its aurora",
    "saturn": "Saturn in infrared",
    "phantom": "Phantom Galaxy",
    "penguin": "Penguin and Egg galaxies",
    "smacs": "SMACS 0723 galaxy cluster",
}

DESCRIPTION = (
    "A founder crest of XieCast, from a fixed run of one hundred. The photograph "
    "set into the crest is a real James Webb Space Telescope image, published by "
    "NASA, ESA and the Canadian Space Agency, embedded whole inside the artwork "
    "rather than linked. It marks founder membership of XieCast: weather and hazard "
    "information gathered from official sources and shown with the source named. "
    "It is a keepsake, not an investment, and no value is promised or implied."
)


def main() -> int:
    manifest = json.loads(MANIFEST.read_text())
    OUT.mkdir(parents=True, exist_ok=True)
    written = 0
    for piece in manifest["pieces"]:
        token = piece["token"]
        sky_key = piece.get("sky", "")
        sky_name = SKY_NAMES.get(sky_key, sky_key.replace("-", " ").title())
        meta = {
            "name": piece.get("name") or f"XieCast Founder #{token:03d}",
            "description": DESCRIPTION,
            "image": f"{SITE}/nft/{token:03d}.svg",
            "external_url": f"{SITE}/founders-crests.html",
            "attributes": [
                {"trait_type": "Collection", "value": "XieCast Founders"},
                {"trait_type": "Edition", "value": f"{token} of {manifest['cap']}"},
                {"trait_type": "Sky", "value": sky_name},
                {"trait_type": "Subject", "value": str(piece.get("subject", "")).title()},
                {"trait_type": "Telescope", "value": "James Webb Space Telescope"},
            ],
        }
        (OUT / f"{token:03d}.json").write_text(json.dumps(meta, indent=1, ensure_ascii=False) + "\n")
        written += 1

    (OUT / "collection.json").write_text(json.dumps({
        "name": "XieCast Founders",
        "description": DESCRIPTION,
        "image": f"{SITE}/nft/001.svg",
        "external_link": f"{SITE}/founders-crests.html",
        "seller_fee_basis_points": 500,
        "fee_recipient": "",
    }, indent=1, ensure_ascii=False) + "\n")
    print(f"wrote {written} token metadata files plus collection.json to {OUT.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
