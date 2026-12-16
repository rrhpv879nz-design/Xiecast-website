# Sports source register

Last checked: 2026-12-16.

This is the rights and coverage record for horse and greyhound records. Horse
racing and greyhound racing are separate lanes and separate pages.

## Safe to use now

| Source | What it gives | Licence | Where it is used |
|---|---|---|---|
| English Wikipedia race pages | Winners, year, trainer, owner, jockey and sometimes sire/dam | CC BY-SA 4.0 | `data/sports/wiki-race-winners.json`, `data/sports/horse-bloodlines.json`, `data/sports/greyhound-bloodlines.json`, `racing-winners.html` |
| Wikidata | Horse identity and parent links where present | CC0 | Not collected yet |
| GBGB race-level deposit, Cobb & Coghlan, Zenodo 19842376 | 1,225,957 runner rows, 216,972 races, 30,992 dogs, 22 tracks, 2022-01-01 to 2026-03-31 | CC-BY-4.0 | `data/sports/gbgb.json`, `greyhounds.html` |
| Queensland greyhound open data (PandaVision) | Sectionals, weights, results | ODC-BY 1.0 | `data/sports/greyhounds.json` |
| Sharman & Wilson race archive, Zenodo 7245845 | 906,027 British horse runs, 1996-2019 | CC0 | `data/sports/horses.json` |
| American Kennel Club stud book registers, Internet Archive | All-breed dog registers, 1878-1935 | Public domain | `data/sports/book-pedigrees.json`; the full index is held back by the site's internal-only rule |
| The General Stud Book, Vols. I-IV, Internet Archive | Horse names, sire and dam, earliest accounts to 1835 | Public domain | `scripts/build_horse_pedigrees.py` |

## Facts, not copied articles

News pages are copyrighted. This project may use a published fact, such as
"the 2024 winner was X", with a link to the page. It must not copy the article
text, a paywalled table or a photograph. Wikipedia is different: its text and
tables are CC BY-SA 4.0, so the source page is named and the data keeps the
licence and attribution. The race table stores facts and links, not prose.

## What was collected

`scripts/collect_wikipedia_racing.py` reads named race pages and stores:

- 96 race pages;
- 7,032 winner rows;
- 4,787 rows with a sire or dam published by the source;
- 959 rows enriched from the winner's Wikipedia infobox;
- 2,666 horse rows and 4,366 greyhound rows.

The greyhound side now covers the major British and Irish competitions,
including the English, Irish, Welsh and Scottish Derbies, the Cesarewitch,
St Leger, Puppy Derby, Oaks, Grand National, Laurels, East Anglian Derby,
TV Trophy, Select Stakes and the Irish classic set. The horse side adds the
Irish Derby, Prix du Jockey Club, King George VI and Queen Elizabeth Stakes,
Breeders' Cup Classic, Queen Mother Champion Chase, King George VI Chase,
the Scottish, Welsh and Irish Grand Nationals, Sussex Stakes, Dewhurst Stakes
and Eclipse Stakes.

`scripts/build_racing_bloodlines.py` writes the chains where both parents were
published: 927 horse chains and 3,860 greyhound chains. A chain is only written
when both a sire and a dam exist; a one-parent row is counted, not guessed.

`Melbourne Cup` and `Cheltenham Gold Cup` still return no table with the current
parser; that is a parser gap, not a claim that no winners exist.

## Gaps that remain

- The English Greyhound Derby table publishes the winner and trainer, not the
  breeding. The winner page is read for sire/dam where it exists.
- The Irish Greyhound Derby table publishes breeding directly.
- The Wikipedia pages do not cover every track, every year or every winner.
- The horse winners' parents are only filled when the winner has a Wikipedia
  page with a `sire` or `dam` field.
- `book-pedigree-index.json` and `horse-pedigree-index.json` are excluded by
  `.gitignore` because the site owner marked the full pedigree indexes as
  internal-only. Do not remove that rule without a fresh rights decision.
- GRI, PMU and GBGB live pages still need a written commercial-rights check.
  The GBGB live API was returning HTTP 503 from this host.

## Images

The race table does not publish photos. A photo is a separate rights decision.

- **Wikimedia Commons:** usable when the file page names a free licence (CC0, CC BY, CC BY-SA). Credit the photographer and link the file page. Some named winners have no free image.
- **Pexels and Unsplash:** useful for generic racing scenes. Their licence is not a model or property release; do not use a recognisable jockey, owner or sponsor to imply endorsement.
- **Getty and other stock archives:** editorial or paid. Do not scrape or re-serve them.
- **News photos:** copyrighted. Do not copy them. A link to the article is allowed; the image is not.
- A named winner needs a free image of that animal, not a generic finish-line picture labelled as the winner.

## Rules

1. Never invent a dog, horse, date, sire or dam.
2. A blank parent is a gap in the source, not permission to guess.
3. Keep horse and greyhound records in separate files and pages.
4. Name the source and licence on the page that shows the record.
5. A winner is not a prediction and is not a betting claim.
