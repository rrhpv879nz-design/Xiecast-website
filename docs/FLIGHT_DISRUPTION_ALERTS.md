# Flight disruption alerts

## Goal

Warn a passenger about a possible delay, ground hold, diversion or cancellation before the airport or airline app does, then let them subscribe to alerts by email or SMS.

## What is shipped now

- `scripts/build_flights_uk.py` builds a UK and Ireland ADS-B snapshot from six receiver points.
- `.github/workflows/flight-refresh.yml` refreshes it every five minutes.
- `scripts/detect_flight_disruptions.py` compares the new snapshot with the previous state.
- `data/flight-alerts.json` holds possible disruption evidence.
- `scripts/verify_flight_alerts.py` matches each possible disruption to the connected official airport board and writes `data/flight-verifications.json`. An ADS-B alert stays unverified until the board names it.
- `xieflight-uk-hd.html` shows a **Possible disruptions** panel and links each alert to the aircraft and a flight-status search.
- `flight-alerts.html` is the alert signup and pricing page, and shows the current evidence beside the official check.
- `scripts/airport_watch.py` reads the official Heathrow JSON API and Gatwick live-flights feed every five minutes.
- `scripts/predict_flight_delays.py` flags a departure when the aircraft is still on the ground after the official scheduled time.
- `scripts/compare_flight_times.py` records the airport's first delayed/cancelled time and our first evidence time.
- `flight-timings.html` shows the measured difference.

## Detection rules

These are evidence rules, not official status.

| Rule | Evidence | Confidence |
|---|---|---|
| Grounded after flight | Aircraft was airborne, then stayed on the ground at the same point for 20+ minutes | Medium |
| Returned to takeoff airport | Aircraft was airborne, then landed within 5 km of its takeoff point | Low |
| Low and slow | Airborne below 6,000 ft and under 180 kt for 8+ minutes | Low |

The first run only creates the baseline. A rule can fire on the second run, after a state change.

## What ADS-B cannot prove

ADS-B does not carry the airline schedule, the gate, the official delay code or a cancellation. A parked aircraft can be normal turnaround. A low aircraft can be a normal approach. A missing aircraft can be a receiver gap.

Therefore:

- no alert may say "cancelled" from ADS-B alone
- every alert must carry the evidence and a verification link
- official airline or airport data must confirm a cancellation before it is sent as a cancellation

## Product and subscription

Planned product:

- free board with the possible-disruption panel
- monthly alert plan for email and SMS
- choose home airports and watch specific flights
- alert only when the evidence crosses the chosen confidence level

The paid path needs, in this order:

1. a real schedule and status feed
2. an SMS or email provider with delivery receipts
3. consent, opt-out and quiet hours
4. a payment provider and cancellation terms
5. a delivery log so a missed alert can be investigated

Until those exist, the signup page stores the request on the device and says delivery is not live. It must not pretend to be a paid live service.

## AI workload design

Each concept has its own workload list in `data/ai-concepts.json`. Five workers vote:

- Flight Evidence owns the flight reader workload.
- Official Board owns the official-check workload.
- Timeline owns the first-seen comparison.
- Camera Watch owns the camera registry.
- Memory Keeper owns the second-brain brief and journal.

The Manager is separate at tier 2. It collects the five votes, runs the rule and proposes a decision. It does not vote and cannot send alone. The Red Team is separate. It challenges the result but does not vote.

Voting rules: 5-0 is strong, 4-1 is review, 3-2 or split is escalate, and an official contradiction blocks.

## Manager and red-team models

The deterministic rules always run. The two model calls are optional and separate.

| Role | Provider | Key | Model | URL |
|---|---|---|---|---|
| Manager | `XIE_MANAGER_PROVIDER` | `XIE_MANAGER_API_KEY` | `XIE_MANAGER_MODEL` | `XIE_MANAGER_API_URL` |
| Red team | `XIE_RED_TEAM_PROVIDER` | `XIE_RED_TEAM_API_KEY` | `XIE_RED_TEAM_MODEL` | `XIE_RED_TEAM_API_URL` |

Provider values: `openai` (any OpenAI-compatible endpoint), `anthropic` or `gemini`. If the key or model is missing, the report says `rules_only` and the deterministic path is used.

The manager may make a decision more cautious, never less cautious. The red team may add a challenge, never a vote. Neither can send a passenger alert. `python3 scripts/ai_workforce.py --list` shows every concept, owner and scheduled job. `--assign AGENT CONCEPT/WORKLOAD` switches an agent. `data/ai-schedule.json` is the ordered list; when a job finishes the scheduler checks the next pending job and runs it. A job with check `none` waits for a human. Tier 3 at 99.9% reliability is the target, not a current claim.

## AI agent design

The agents are workers around a deterministic evidence store, not a replacement for it.

1. **Collector** pulls ADS-B, airport status and airline status on a schedule.
2. **Evidence** compares snapshots and writes structured facts with timestamps.
3. **Verifier** checks the fact against an official source and assigns a confidence.
4. **Writer** turns verified facts into a short passenger message.
5. **Notifier** sends only after consent, rate limit and confidence checks.
6. **Auditor** records what was sent, when, and from which source.

The first three can run without an LLM. The writer can use one. The notifier must be deterministic and human-gated for cancellation claims.

## Why "beat the airport" is not guaranteed

An ADS-B receiver can see a return to stand or a diversion before a public status page updates. That is a real speed advantage for observable events. It cannot know an airline decision before the airline makes it. The honest promise is:

> faster evidence, clearly labelled, with an official check before a cancellation claim.

## Build checklist

- [x] Full UK and Ireland ADS-B snapshot, refreshed every five minutes
- [x] State comparison and possible-disruption JSON
- [x] Alert panel on the flight board
- [x] Official check for every possible ADS-B disruption, with unverified alerts kept unverified
- [x] Persistent architecture note in GitHub
- [ ] Official schedule and status feed
- [ ] SMS and email delivery with consent
- [ ] Payment and monthly plan
- [ ] Alert delivery log and audit page
- [x] Read official Heathrow and Gatwick departure boards
- [x] Record airport first-seen times and our first-seen times
- [x] Predict departure delay from ground state
- [ ] Backtest against a week of snapshots
- [ ] Human review queue for cancellation claims
