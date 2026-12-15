# UK and Ireland airport sources

The board needs two things from every airport:

1. the scheduled time, and
2. the first time the airport changes a flight to delayed or cancelled.

There is no single free official feed for every UK and Ireland airport. Each airport publishes a different page, widget or API. The watcher therefore uses one adapter per source and stores the same fields for all of them.

## Connected now

| Airport | Code | Source | Method |
|---|---|---|---|
| Heathrow | LHR | `api-dp-prod.dp.heathrow.com/pihub/flights/departures?date=...` | JSON |
| Gatwick | LGW | `gatwickairport.com/.../LiveFlights-FetchFlights` | HTML table |
| Luton | LTN | `london-luton.co.uk/flights/departures` | HTML data attributes |
| Dublin | DUB | `dublinairport.com/api/flight-listing/departures?date=...&limit=100` | JSON |
| Southampton | SOU | `southamptonairport.com/Umbraco/api/FlightsApi/RetrieveFlights` | JSON |
| Aberdeen | ABZ | `aberdeenairport.com/Umbraco/api/FlightsApi/RetrieveFlights` | JSON |
| Manchester | MAN | `d3ebfrkw2baepa.cloudfront.net` GraphQL `allDeparturesWithinMonth` | JSON GraphQL |
| Stansted | STN | `d3ebfrkw2baepa.cloudfront.net` GraphQL `allDeparturesWithinMonth` | JSON GraphQL |
| East Midlands | EMA | `d3ebfrkw2baepa.cloudfront.net` GraphQL `allDeparturesWithinMonth` | JSON GraphQL |
| Bristol | BRS | `bristolairport.co.uk/arrivals-and-departures/departures/?view=next24hours` | HTML table |
| Liverpool | LPL | `lpl.content.kmp.co.uk/api/liveflightsapi/retrieveliveflights?iataCode=lpl` | JSON |
| Shannon | SNN | `snn.content.kmp.co.uk/api/liveflightsapi/retrieveliveflights?iataCode=snn` | JSON |
| Exeter | EXT | `exeter-airport.co.uk/arrivals-departures/` | HTML table |
| Norwich | NWI | `norwichairport.co.uk/arrivals-departures/` | HTML table |
| Bournemouth | BOH | `bournemouthairport.com/arrivals-departures/` | HTML table |
| Belfast International | BFS | `belfastairport.com/act/flight-tracker/flights/departures` | JSON |
| Belfast City | BHD | `belfastcityairport.com/flight-info/departures` | HTML table |
| Cork | ORK | `corkairport.com/api/flight-listing/departures?date=...` | JSON |
| Edinburgh | EDI | `kabrudlev2.edinburghairport.com/api/flights/departures` | JSON |
| Glasgow Prestwick | PIK | `glasgowprestwick.com/wp-admin/admin-ajax.php?action=pa_fids_flights&type=departures` | JSON |
| Inverness | INV | `hial.co.uk/inverness-airport/` | HTML table |

These twenty-one write `data/airport-status.json`, `data/airport-status-summary.json`, `data/airport-status-state.json` and `data/airport-status-history.jsonl`.

The Manchester, Stansted and East Midlands public pages use `/departures/`, not `/flights/departures/`. The earlier 404s came from guessing the wrong path. The boards are fed by the MAG GraphQL endpoint above; it accepts a plain POST with no API key from this host.

## Next candidates

| Airport | Code | Status |
|---|---|---|
| Newcastle | NCL | Cloudflare Turnstile challenge (403) from this host; the board is server-rendered behind it. |
| Glasgow | GLA | Cloudflare Turnstile challenge (403) from this host; the Umbraco API is also behind it. |
| Birmingham | BHX | Cloudflare challenge (403) from this host. |
| Cardiff | CWL | Page reachable; flight data comes from a FlightRadar widget, not an official board feed. |
| London City | LCY | Cloudflare challenge (403) from this host. |
| Leeds Bradford | LBA | Rate-limited (429) from this host. |

Smaller airports (Newquay, Teesside, Humberside, Kirkwall, Sumburgh, Isle of Man, Jersey, Guernsey, Kerry, Ireland West, Donegal, Derry, Waterford) need the same per-airport check.

## What "all flights" requires

- One adapter per airport, not one universal scraper. The pages use different HTML, JSON and JavaScript widgets.
- A five-minute poll gives five-minute announcement resolution. A faster poll costs more requests and may be blocked.
- Official status must stay the source of truth. ADS-B can see an aircraft return to stand, but it cannot see an airline's cancellation decision.
- Every record keeps the original scheduled time, the official status time, the airport's first-seen timestamp and our first-seen timestamp. That is the comparison the product needs.
