# Flight alert competitors

Research date: 2026-12-15. This is a market scan, not a legal or investment review.

## Short answer

Yes. The idea is already being done in the UK and worldwide, at consumer and data-provider level. The crowded part is "flight status and alerts". The less crowded part is a **UK regional airport first-warning service with published lead-time evidence**.

## Consumer apps

| Product | Home | What it does | Relevance |
|---|---|---|---|
| Flighty | US | iOS flight tracker, delay predictions, alerts; markets itself as faster than airlines | Closest direct consumer competitor |
| FlightAware | US | Live tracking, flight status, airport delays, alerts; also sells data feeds | Strong data and brand |
| Flightradar24 | Sweden | Live tracking and flight alerts | Strong global tracking |
| FlightStats | US | Flight status, airport delays, developer API | Data and white-label competitor |
| TripIt Pro | US | Itinerary organiser with flight alerts | Adjacent, weaker on live evidence |
| Google Flights | US | Flight search, delay predictions and alerts | Massive distribution |
| AirHelp | Germany/UK | Delay compensation claims, not early warning | Different job, same passenger |

## Data providers

| Product | Home | What it sells |
|---|---|---|
| Cirium | UK | Aviation analytics, flight status and schedules to businesses |
| OAG | UK | Flight data, schedules and status to airports, airlines and travel tech |
| FlightAware Firehose | US | ADS-B and flight data feed |
| FlightStats API | US | Flight status API |

## Airport and airline apps

Heathrow, Gatwick, Dublin and the airlines already publish official departure status. Their data is the source of truth. A new service cannot know an airline cancellation before the airline decides it.

## What is genuinely different

1. **Lead time on observable events.** A return to stand, a long ground hold or a diversion can be visible on ADS-B before a public page changes. This is measurable.
2. **UK regional coverage.** Heathrow and Gatwick are well covered. Southampton, Exeter, Norwich, Bournemouth and similar airports are less well served by consumer alert apps.
3. **Honest evidence.** Show the aircraft state, the first-seen time and the official status side by side. Do not call an ADS-B guess a cancellation.
4. **Price and simplicity.** A low monthly email/SMS plan for one home airport can beat a complex global tracker for a leisure traveller.

## What is not different

- A raw map of aircraft. Flightradar24 and FlightAware already own that.
- A generic "flight delayed" push. Airlines and airports already send it.
- A promise to beat the airline on a cancellation. The airline makes the decision; ADS-B only sees the result.

## Measurement plan

The code now stores:

- first time the airport shows a flight as delayed or cancelled
- first time our ADS-B evidence flags the same flight
- first time our ground-state prediction flags the same flight

`flight-timings.html` displays the difference. Positive means we were earlier. A useful product needs a positive median over a meaningful sample, not one good example.

## Sources

- Flighty: https://flighty.com
- FlightAware: https://www.flightaware.com
- Flightradar24: https://www.flightradar24.com
- FlightStats: https://www.flightstats.com
- Cirium: https://www.cirium.com
- OAG: https://www.oag.com
- TripIt: https://www.tripit.com
- AirHelp: https://www.airhelp.com
