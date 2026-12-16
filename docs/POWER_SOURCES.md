# XiePower source register

Last checked: 2026-12-16.

XiePower writes `data/power/outages-world.json` from public utility feeds.
`scripts/build_power_world.py` runs from `.github/workflows/power-refresh.yml`
every five minutes, after the UK and Ireland flat file is refreshed.

## Verified feeds

| Country | Utility | What it publishes | Feed |
|---|---|---|---|
| GB | UK Power Networks | Live faults for London, the South East and East of England | Existing `outages.json` feed |
| IE | ESB Networks | PowerCheck outages affecting more than ten properties | Existing `outages.json` feed |
| PT | E-Redes | Scheduled distribution works in mainland Portugal; parish and postcode, no coordinates or customer counts | OpenDataSoft `network-scheduling-work` |
| BE | Elia | Transmission-grid component unavailabilities; not a customer cut list and no coordinates | OpenDataSoft `ods203` |
| AU | Western Power | Live outage areas in Western Australia, with customer counts and restoration estimates | ArcGIS FeatureServer `WP_Outage_Prod` |
| NZ | Vector | Unplanned and planned outage area shapes for the Auckland network; no customer count or restoration time in the shape feed | Vector public map API |

## Rules

- A country block is written as `has_feed: true` only when a reader returns
  rows or an empty but successful answer from that utility.
- A failed reader is recorded in `errors`; it does not become a fake outage.
- A country with no verified machine-readable feed is a `has_feed: false`
  block. It is not blank and it is not filled with an invented cut.
- Planned works are marked `planned`. A transmission-grid component is not a
  customer power cut and says so.
- No paid or scraped feed is used.

## Remaining gaps

69 country blocks have no public machine-readable feed verified from this
host. The main reasons are:

- the utility publishes only a JavaScript map or an address search;
- the national operator publishes generation or price data, not outages;
- the page blocks automated access (for example Incapsula on SA Power
  Networks);
- a commercial data licence is required.

The page must keep those blocks as no-feed. Adding a map link is allowed;
inventing a row is not.
