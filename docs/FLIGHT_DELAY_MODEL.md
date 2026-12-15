# Later-day flight delay risk

The forecast is deliberately transparent. It does not ask a language model to invent a delay.

## Inputs

- Official airport departure boards: scheduled time, current status and the first time a status changed.
- ADS-B snapshot: callsign, registration, position, altitude and ground speed.
- `adsbdb.com` route lookup: origin, destination and airport coordinates.

## Factors

1. **Airline pressure** — share of that airline's already-observed flights that were delayed or cancelled. Small samples are smoothed.
2. **Airport pressure** — share of already-observed flights at that airport that were late.
3. **Route pressure** — share of the same airline and destination, or the same destination when the airline route sample is too small.
4. **Cascade** — an earlier delay by the same airline carries forward with a two-hour decay. This is the knock-on effect when an aircraft or crew is late and the airline does not recover quickly.
5. **Time of day** — later flights have more chance to inherit earlier disruption.
6. **Live aircraft** — if the callsign is visible on the ground close to departure, or still airborne after the scheduled time, the risk rises. When a registration is visible, a delay on that tail is stronger evidence than an airline-level cascade.

## Output

`risk_score` is 0–100. `expected_delay_min` is an illustrative delay, not a promise. `confidence` reflects sample size. The page shows the reasons behind each score.

## Limits

- The airport boards do not publish the aircraft tail. The watcher attaches a registration only when the callsign is currently visible on ADS-B. Future flights that are not yet airborne show a fleet prefix, not an exact tail. The cascade uses the airline as a proxy when the tail is unknown.
- Twelve airports are connected now: Heathrow, Gatwick, Luton, Dublin, Southampton, Aberdeen, Manchester, Stansted, East Midlands, Bristol, Liverpool and Shannon.
- The model sees only flights that are already on the board. It cannot score a flight that has not been published.
- Official airport status remains the source of truth.
